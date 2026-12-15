# --- Notifications : service Python d'envoi d'e-mails et Mailpit (SMTP de test) ---
#
# Mailpit capture tous les e-mails : rien ne sort du cluster. Pour un vrai relais SMTP,
# remplacez SMTP_HOST/SMTP_PORT (et ajoutez SMTP_USERNAME/SMTP_PASSWORD depuis un Secret).

resource "kubernetes_deployment_v1" "mailpit" {
  metadata {
    name      = "mailpit"
    namespace = kubernetes_namespace_v1.guichet.metadata[0].name
    labels = {
      app = "mailpit"
    }
  }

  spec {
    replicas = 1

    selector {
      match_labels = {
        app = "mailpit"
      }
    }

    template {
      metadata {
        labels = {
          app = "mailpit"
        }
      }

      spec {
        container {
          name              = "mailpit"
          image             = var.mailpit_image
          image_pull_policy = "IfNotPresent"

          port {
            name           = "smtp"
            container_port = 1025
          }

          port {
            name           = "http"
            container_port = 8025
          }

          # Garde au plus 500 messages (sans volume : ils disparaissent au redémarrage)
          env {
            name  = "MP_MAX_MESSAGES"
            value = "500"
          }

          resources {
            requests = {
              cpu    = "25m"
              memory = "32Mi"
            }
            limits = {
              cpu    = "250m"
              memory = "128Mi"
            }
          }

          readiness_probe {
            http_get {
              path = "/readyz"
              port = 8025
            }
            period_seconds = 10
          }

          liveness_probe {
            http_get {
              path = "/livez"
              port = 8025
            }
            period_seconds = 20
          }
        }
      }
    }
  }
}

resource "kubernetes_service_v1" "mailpit" {
  metadata {
    name      = "mailpit"
    namespace = kubernetes_namespace_v1.guichet.metadata[0].name
    labels = {
      app = "mailpit"
    }
  }

  spec {
    selector = {
      app = "mailpit"
    }

    port {
      name        = "smtp"
      port        = 1025
      target_port = 1025
    }
  }
}

resource "kubernetes_service_v1" "mailpit_ui" {
  metadata {
    name      = "mailpit-ui"
    namespace = kubernetes_namespace_v1.guichet.metadata[0].name
    labels = {
      app = "mailpit"
    }
  }

  spec {
    type = "NodePort"

    selector = {
      app = "mailpit"
    }

    port {
      name        = "http"
      port        = 8025
      target_port = 8025
      node_port   = var.mailpit_node_port
    }
  }
}

resource "kubernetes_service_v1" "notification" {
  metadata {
    name      = "notification-service"
    namespace = kubernetes_namespace_v1.guichet.metadata[0].name
    labels = {
      app = "notification"
    }
  }

  spec {
    selector = {
      app = "notification"
    }

    port {
      name        = "http"
      port        = 8083
      target_port = 8083
    }
  }
}

resource "kubernetes_deployment_v1" "notification" {
  metadata {
    name      = "notification"
    namespace = kubernetes_namespace_v1.guichet.metadata[0].name
    labels = {
      app = "notification"
    }
  }

  spec {
    # Sans état : les e-mails à envoyer attendent dans l'outbox du service réservation
    replicas = 1

    selector {
      match_labels = {
        app = "notification"
      }
    }

    template {
      metadata {
        labels = {
          app = "notification"
        }
      }

      spec {
        container {
          name              = "notification"
          image             = var.notification_image
          image_pull_policy = "IfNotPresent"

          port {
            name           = "http"
            container_port = 8083
          }

          env {
            name  = "SMTP_HOST"
            value = "mailpit"
          }

          env {
            name  = "SMTP_PORT"
            value = "1025"
          }

          env {
            name  = "MAIL_FROM"
            value = var.mail_from
          }

          # Liens des e-mails (voir la réservation, autres dates)
          env {
            name  = "FRONT_BASE_URL"
            value = "http://${var.front_node_ip}:${var.front_node_port}"
          }

          resources {
            requests = {
              cpu    = "50m"
              memory = "64Mi"
            }
            limits = {
              cpu    = "500m"
              memory = "256Mi"
            }
          }

          readiness_probe {
            http_get {
              path = "/health/readiness"
              port = 8083
            }
            period_seconds = 10
          }

          liveness_probe {
            http_get {
              path = "/health/liveness"
              port = 8083
            }
            period_seconds = 20
          }
        }
      }
    }
  }
}
