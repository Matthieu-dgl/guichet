terraform {
  required_version = ">= 1.6.0"

  required_providers {
    kubernetes = {
      source  = "hashicorp/kubernetes"
      version = "~> 2.35"
    }
  }
}

provider "kubernetes" {
  config_path = pathexpand(var.kubeconfig_path)
}

resource "kubernetes_namespace_v1" "guichet" {
  metadata {
    name = var.namespace
  }
}

resource "kubernetes_secret_v1" "catalogue_database" {
  metadata {
    name      = "catalogue-database"
    namespace = kubernetes_namespace_v1.guichet.metadata[0].name
  }

  type = "Opaque"

  data = {
    username = var.database_username
    password = var.database_password
  }
}

resource "kubernetes_service_v1" "catalogue_database" {
  metadata {
    name      = "catalogue-db"
    namespace = kubernetes_namespace_v1.guichet.metadata[0].name
    labels = {
      app = "catalogue-db"
    }
  }

  spec {
    cluster_ip = "None"

    selector = {
      app = "catalogue-db"
    }

    port {
      name        = "postgres"
      port        = 5432
      target_port = 5432
    }
  }
}

resource "kubernetes_stateful_set_v1" "catalogue_database" {
  metadata {
    name      = "catalogue-db"
    namespace = kubernetes_namespace_v1.guichet.metadata[0].name
  }

  spec {
    replicas     = 1
    service_name = kubernetes_service_v1.catalogue_database.metadata[0].name

    selector {
      match_labels = {
        app = "catalogue-db"
      }
    }

    template {
      metadata {
        labels = {
          app = "catalogue-db"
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
            value = var.database_name
          }

          env {
            name = "POSTGRES_USER"
            value_from {
              secret_key_ref {
                name = kubernetes_secret_v1.catalogue_database.metadata[0].name
                key  = "username"
              }
            }
          }

          env {
            name = "POSTGRES_PASSWORD"
            value_from {
              secret_key_ref {
                name = kubernetes_secret_v1.catalogue_database.metadata[0].name
                key  = "password"
              }
            }
          }

          resources {
            requests = {
              cpu    = "200m"
              memory = "256Mi"
            }
            limits = {
              cpu    = "1"
              memory = "768Mi"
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
            path = var.database_host_path
            type = "DirectoryOrCreate"
          }
        }
      }
    }
  }
}

resource "kubernetes_service_v1" "catalogue" {
  metadata {
    name      = "catalogue-service"
    namespace = kubernetes_namespace_v1.guichet.metadata[0].name
    labels = {
      app = "catalogue"
    }
  }

  spec {
    selector = {
      app = "catalogue"
    }

    port {
      name        = "http"
      port        = 8080
      target_port = 8080
    }
  }
}

resource "kubernetes_deployment_v1" "catalogue" {
  metadata {
    name      = "catalogue"
    namespace = kubernetes_namespace_v1.guichet.metadata[0].name
    labels = {
      app = "catalogue"
    }
  }

  spec {
    replicas = 1

    selector {
      match_labels = {
        app = "catalogue"
      }
    }

    template {
      metadata {
        labels = {
          app = "catalogue"
        }
        # Collecté par Prometheus (namespace supervision), job kubernetes-pods
        annotations = {
          "prometheus.io/scrape" = "true"
          "prometheus.io/path"   = "/actuator/prometheus"
          "prometheus.io/port"   = "8080"
        }
      }

      spec {
        container {
          name              = "catalogue"
          image             = var.catalogue_image
          image_pull_policy = "IfNotPresent"

          port {
            name           = "http"
            container_port = 8080
          }

          env {
            name  = "SPRING_DATASOURCE_URL"
            value = "jdbc:postgresql://catalogue-db:5432/${var.database_name}"
          }

          env {
            name = "SPRING_DATASOURCE_USERNAME"
            value_from {
              secret_key_ref {
                name = kubernetes_secret_v1.catalogue_database.metadata[0].name
                key  = "username"
              }
            }
          }

          env {
            name = "SPRING_DATASOURCE_PASSWORD"
            value_from {
              secret_key_ref {
                name = kubernetes_secret_v1.catalogue_database.metadata[0].name
                key  = "password"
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
              port = 8080
            }
            period_seconds    = 10
            failure_threshold = 30
          }

          readiness_probe {
            http_get {
              path = "/actuator/health/readiness"
              port = 8080
            }
            period_seconds = 5
          }

          liveness_probe {
            http_get {
              path = "/actuator/health/liveness"
              port = 8080
            }
            period_seconds = 10
          }
        }
      }
    }
  }
}

resource "kubernetes_service_v1" "front" {
  metadata {
    name      = "front"
    namespace = kubernetes_namespace_v1.guichet.metadata[0].name
    labels = {
      app = "front"
    }
  }

  spec {
    type = "NodePort"

    selector = {
      app = "front"
    }

    port {
      name        = "http"
      port        = 3000
      target_port = 3000
      node_port   = var.front_node_port
    }
  }
}

resource "kubernetes_deployment_v1" "front" {
  metadata {
    name      = "front"
    namespace = kubernetes_namespace_v1.guichet.metadata[0].name
    labels = {
      app = "front"
    }
  }

  spec {
    replicas = 1

    selector {
      match_labels = {
        app = "front"
      }
    }

    template {
      metadata {
        labels = {
          app = "front"
        }
      }

      spec {
        container {
          name              = "front"
          image             = var.front_image
          image_pull_policy = "IfNotPresent"

          port {
            name           = "http"
            container_port = 3000
          }

          env {
            name  = "CATALOGUE_API_URL"
            value = "http://catalogue-service:8080"
          }

          env {
            name  = "RESERVATION_API_URL"
            value = "http://reservation-service:8081"
          }

          # Clé publiable : publique par nature, transmise au navigateur par le formulaire de paiement
          env {
            name  = "STRIPE_PUBLISHABLE_KEY"
            value = var.stripe_publishable_key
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
        }
      }
    }
  }
}

# --- Réservations : base dédiée et service (le front l'appelle côté serveur) ---

resource "kubernetes_secret_v1" "reservation_database" {
  metadata {
    name      = "reservation-database"
    namespace = kubernetes_namespace_v1.guichet.metadata[0].name
  }

  type = "Opaque"

  data = {
    username = var.reservation_database_username
    password = var.reservation_database_password
  }
}

resource "kubernetes_service_v1" "reservation_database" {
  metadata {
    name      = "reservation-db"
    namespace = kubernetes_namespace_v1.guichet.metadata[0].name
    labels = {
      app = "reservation-db"
    }
  }

  spec {
    cluster_ip = "None"

    selector = {
      app = "reservation-db"
    }

    port {
      name        = "postgres"
      port        = 5432
      target_port = 5432
    }
  }
}

resource "kubernetes_stateful_set_v1" "reservation_database" {
  metadata {
    name      = "reservation-db"
    namespace = kubernetes_namespace_v1.guichet.metadata[0].name
  }

  spec {
    replicas     = 1
    service_name = kubernetes_service_v1.reservation_database.metadata[0].name

    selector {
      match_labels = {
        app = "reservation-db"
      }
    }

    template {
      metadata {
        labels = {
          app = "reservation-db"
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
            value = var.reservation_database_name
          }

          env {
            name = "POSTGRES_USER"
            value_from {
              secret_key_ref {
                name = kubernetes_secret_v1.reservation_database.metadata[0].name
                key  = "username"
              }
            }
          }

          env {
            name = "POSTGRES_PASSWORD"
            value_from {
              secret_key_ref {
                name = kubernetes_secret_v1.reservation_database.metadata[0].name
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
            path = var.reservation_database_host_path
            type = "DirectoryOrCreate"
          }
        }
      }
    }
  }
}

resource "kubernetes_service_v1" "reservation" {
  metadata {
    name      = "reservation-service"
    namespace = kubernetes_namespace_v1.guichet.metadata[0].name
    labels = {
      app = "reservation"
    }
  }

  spec {
    selector = {
      app = "reservation"
    }

    port {
      name        = "http"
      port        = 8081
      target_port = 8081
    }
  }
}

resource "kubernetes_deployment_v1" "reservation" {
  metadata {
    name      = "reservation"
    namespace = kubernetes_namespace_v1.guichet.metadata[0].name
    labels = {
      app = "reservation"
    }
  }

  spec {
    # Une seule instance suffit, mais plusieurs seraient sûres : la prise de places est atomique en base
    replicas = 1

    selector {
      match_labels = {
        app = "reservation"
      }
    }

    template {
      metadata {
        labels = {
          app = "reservation"
        }
        # Collecté par Prometheus (namespace supervision), job kubernetes-pods
        annotations = {
          "prometheus.io/scrape" = "true"
          "prometheus.io/path"   = "/actuator/prometheus"
          "prometheus.io/port"   = "8081"
        }
      }

      spec {
        container {
          name              = "reservation"
          image             = var.reservation_image
          image_pull_policy = "IfNotPresent"

          port {
            name           = "http"
            container_port = 8081
          }

          env {
            name  = "SPRING_DATASOURCE_URL"
            value = "jdbc:postgresql://reservation-db:5432/${var.reservation_database_name}"
          }

          env {
            name = "SPRING_DATASOURCE_USERNAME"
            value_from {
              secret_key_ref {
                name = kubernetes_secret_v1.reservation_database.metadata[0].name
                key  = "username"
              }
            }
          }

          env {
            name = "SPRING_DATASOURCE_PASSWORD"
            value_from {
              secret_key_ref {
                name = kubernetes_secret_v1.reservation_database.metadata[0].name
                key  = "password"
              }
            }
          }

          env {
            name  = "CATALOGUE_API_URL"
            value = "http://catalogue-service:8080"
          }

          env {
            name  = "PAYMENT_API_URL"
            value = "http://payment-service:8082"
          }

          env {
            name  = "NOTIFICATION_API_URL"
            value = "http://notification-service:8083"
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
              port = 8081
            }
            period_seconds    = 10
            failure_threshold = 30
          }

          readiness_probe {
            http_get {
              path = "/actuator/health/readiness"
              port = 8081
            }
            period_seconds = 5
          }

          liveness_probe {
            http_get {
              path = "/actuator/health/liveness"
              port = 8081
            }
            period_seconds = 10
          }
        }
      }
    }
  }
}
