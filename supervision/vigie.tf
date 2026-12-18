# --- Vigie : tableau de bord maison (SvelteKit), source dans ./vigie ---
# Il interroge Prometheus et Loki côté serveur, par leurs adresses internes : seul Vigie est exposé.

resource "kubernetes_deployment_v1" "vigie" {
  metadata {
    name      = "vigie"
    namespace = kubernetes_namespace_v1.supervision.metadata[0].name
    labels = {
      app = "vigie"
    }
  }

  spec {
    replicas = 1

    selector {
      match_labels = {
        app = "vigie"
      }
    }

    template {
      metadata {
        labels = {
          app = "vigie"
        }
      }

      spec {
        node_selector        = local.on_supervision_node.nodeSelector
        service_account_name = kubernetes_service_account_v1.vigie.metadata[0].name
        # Jeton du compte de service, pour piloter les workloads (voir le RBAC plus bas)
        automount_service_account_token = true

        toleration {
          key      = "node-role.kubernetes.io/control-plane"
          operator = "Exists"
          effect   = "NoSchedule"
        }

        security_context {
          run_as_non_root = true
          run_as_user     = 1000
          seccomp_profile {
            type = "RuntimeDefault"
          }
        }

        container {
          name              = "vigie"
          image             = var.vigie_image
          image_pull_policy = "IfNotPresent"

          port {
            name           = "http"
            container_port = 3000
          }

          env {
            name  = "PROMETHEUS_URL"
            value = "http://prometheus-server.${var.namespace}.svc.cluster.local"
          }

          env {
            name  = "LOKI_URL"
            value = "http://loki.${var.namespace}.svc.cluster.local:3100"
          }

          env {
            name  = "CONTROL_NAMESPACES"
            value = join(",", var.vigie_control_namespaces)
          }

          # CA du cluster, pour que Node fasse confiance à l'API Kubernetes
          env {
            name  = "NODE_EXTRA_CA_CERTS"
            value = "/var/run/secrets/kubernetes.io/serviceaccount/ca.crt"
          }

          resources {
            requests = {
              cpu    = "20m"
              memory = "64Mi"
            }
            limits = {
              cpu    = "500m"
              memory = "256Mi"
            }
          }

          readiness_probe {
            http_get {
              path = "/"
              port = "http"
            }
            period_seconds = 10
          }

          liveness_probe {
            http_get {
              path = "/"
              port = "http"
            }
            initial_delay_seconds = 10
            period_seconds        = 20
          }

          security_context {
            allow_privilege_escalation = false
            read_only_root_filesystem  = true
            capabilities {
              drop = ["ALL"]
            }
          }
        }
      }
    }
  }

  depends_on = [helm_release.prometheus, helm_release.loki]
}

resource "kubernetes_service_v1" "vigie" {
  metadata {
    name      = "vigie"
    namespace = kubernetes_namespace_v1.supervision.metadata[0].name
    labels = {
      app = "vigie"
    }
  }

  spec {
    type = "NodePort"

    selector = {
      app = "vigie"
    }

    port {
      name        = "http"
      port        = 80
      target_port = "http"
      node_port   = var.vigie_node_port
    }
  }
}

# --- Pilotage : Vigie peut démarrer, arrêter, redémarrer et mettre à l'échelle les workloads ---
# Droits limités aux namespaces de var.vigie_control_namespaces (Role, pas ClusterRole).

resource "kubernetes_service_account_v1" "vigie" {
  metadata {
    name      = "vigie"
    namespace = kubernetes_namespace_v1.supervision.metadata[0].name
  }
}

resource "kubernetes_role_v1" "vigie_control" {
  for_each = toset(var.vigie_control_namespaces)

  metadata {
    name      = "vigie-control"
    namespace = each.value
  }

  rule {
    api_groups = ["apps"]
    resources  = ["deployments", "statefulsets"]
    verbs      = ["get", "list", "watch", "patch"]
  }

  rule {
    api_groups = [""]
    resources  = ["pods"]
    verbs      = ["get", "list", "watch", "delete"]
  }

  rule {
    api_groups = [""]
    resources  = ["events"]
    verbs      = ["get", "list", "watch"]
  }
}

resource "kubernetes_role_binding_v1" "vigie_control" {
  for_each = toset(var.vigie_control_namespaces)

  metadata {
    name      = "vigie-control"
    namespace = each.value
  }

  role_ref {
    api_group = "rbac.authorization.k8s.io"
    kind      = "Role"
    name      = kubernetes_role_v1.vigie_control[each.key].metadata[0].name
  }

  subject {
    kind      = "ServiceAccount"
    name      = kubernetes_service_account_v1.vigie.metadata[0].name
    namespace = kubernetes_service_account_v1.vigie.metadata[0].namespace
  }
}
