# --- Paiement : base dédiée et service, seul détenteur de la clé secrète Stripe ---
#
# La clé vient de TF_VAR_stripe_secret_key : elle n'apparaît dans aucun fichier suivi
# (elle reste en revanche dans l'état Terraform, à protéger comme tel).

resource "kubernetes_secret_v1" "stripe" {
  metadata {
    name      = "stripe"
    namespace = kubernetes_namespace_v1.guichet.metadata[0].name
  }

  type = "Opaque"

  data = {
    secret-key = var.stripe_secret_key
  }
}

resource "kubernetes_secret_v1" "payment_database" {
  metadata {
    name      = "payment-database"
    namespace = kubernetes_namespace_v1.guichet.metadata[0].name
  }

  type = "Opaque"

  data = {
    username = var.payment_database_username
    password = var.payment_database_password
  }
}

resource "kubernetes_service_v1" "payment_database" {
  metadata {
    name      = "payment-db"
    namespace = kubernetes_namespace_v1.guichet.metadata[0].name
    labels = {
      app = "payment-db"
    }
  }

  spec {
    cluster_ip = "None"

    selector = {
      app = "payment-db"
    }

    port {
      name        = "postgres"
      port        = 5432
      target_port = 5432
    }
  }
}

resource "kubernetes_stateful_set_v1" "payment_database" {
  metadata {
    name      = "payment-db"
    namespace = kubernetes_namespace_v1.guichet.metadata[0].name
  }

  spec {
    replicas     = 1
    service_name = kubernetes_service_v1.payment_database.metadata[0].name

    selector {
      match_labels = {
        app = "payment-db"
      }
    }

    template {
      metadata {
        labels = {
          app = "payment-db"
        }
      }

      spec {
        node_selector = {
          "kubernetes.io/hostname" = var.database_node
        }

        container {
          name              = "postgres"
          image             = var.database_image
          image_pull_policy = "IfNotPresent"

          port {
            name           = "postgres"
            container_port = 5432
          }

          env {
            name  = "POSTGRES_DB"
            value = var.payment_database_name
          }

          env {
            name = "POSTGRES_USER"
            value_from {
              secret_key_ref {
                name = kubernetes_secret_v1.payment_database.metadata[0].name
                key  = "username"
              }
            }
          }

          env {
            name = "POSTGRES_PASSWORD"
            value_from {
              secret_key_ref {
                name = kubernetes_secret_v1.payment_database.metadata[0].name
                key  = "password"
              }
            }
          }

          resources {
            requests = {
              cpu    = "100m"
              memory = "128Mi"
            }
            limits = {
              cpu    = "500m"
              memory = "512Mi"
            }
          }

          readiness_probe {
            exec {
              command = ["/bin/sh", "-c", "pg_isready -U \"$POSTGRES_USER\" -d \"$POSTGRES_DB\""]
            }
            initial_delay_seconds = 5
            period_seconds        = 10
          }

          volume_mount {
            name       = "postgres-data"
            mount_path = "/var/lib/postgresql"
          }
        }

        volume {
          name = "postgres-data"
          host_path {
            path = var.payment_database_host_path
            type = "DirectoryOrCreate"
          }
        }
      }
    }
  }
}

resource "kubernetes_service_v1" "payment" {
  metadata {
    name      = "payment-service"
    namespace = kubernetes_namespace_v1.guichet.metadata[0].name
    labels = {
      app = "payment"
    }
  }

  spec {
    selector = {
      app = "payment"
    }

    port {
      name        = "http"
      port        = 8082
      target_port = 8082
    }
  }
}

resource "kubernetes_deployment_v1" "payment" {
  metadata {
    name      = "payment"
    namespace = kubernetes_namespace_v1.guichet.metadata[0].name
    labels = {
      app = "payment"
    }
  }

  spec {
    # Idempotent côté Stripe (clé par réservation) et verrou par paiement en base
    replicas = 1

    selector {
      match_labels = {
        app = "payment"
      }
    }

    template {
      metadata {
        labels = {
          app = "payment"
        }
        # Collecté par Prometheus (namespace supervision), job kubernetes-pods
        annotations = {
          "prometheus.io/scrape" = "true"
          "prometheus.io/path"   = "/actuator/prometheus"
          "prometheus.io/port"   = "8082"
        }
      }

      spec {
        container {
          name              = "payment"
          image             = var.payment_image
          image_pull_policy = "IfNotPresent"

          port {
            name           = "http"
            container_port = 8082
          }

          env {
            name  = "SPRING_DATASOURCE_URL"
            value = "jdbc:postgresql://payment-db:5432/${var.payment_database_name}"
          }

          env {
            name = "SPRING_DATASOURCE_USERNAME"
            value_from {
              secret_key_ref {
                name = kubernetes_secret_v1.payment_database.metadata[0].name
                key  = "username"
              }
            }
          }

          env {
            name = "SPRING_DATASOURCE_PASSWORD"
            value_from {
              secret_key_ref {
                name = kubernetes_secret_v1.payment_database.metadata[0].name
                key  = "password"
              }
            }
          }

          env {
            name = "STRIPE_SECRET_KEY"
            value_from {
              secret_key_ref {
                name = kubernetes_secret_v1.stripe.metadata[0].name
                key  = "secret-key"
              }
            }
          }

          resources {
            requests = {
              cpu    = "250m"
              memory = "512Mi"
            }
            limits = {
              cpu    = "1"
              memory = "1Gi"
            }
          }

          startup_probe {
            http_get {
              path = "/actuator/health/liveness"
              port = 8082
            }
            period_seconds    = 10
            failure_threshold = 30
          }

          readiness_probe {
            http_get {
              path = "/actuator/health/readiness"
              port = 8082
            }
            period_seconds = 5
          }

          liveness_probe {
            http_get {
              path = "/actuator/health/liveness"
              port = 8082
            }
            period_seconds = 10
          }
        }
      }
    }
  }
}
