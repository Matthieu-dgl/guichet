# --- Grafana (chart grafana-community/grafana) ---
# Sources de données Prometheus et Loki provisionnées, dashboards chargés au démarrage
# (téléchargés depuis grafana.com, plus le dashboard maison dashboards/pods.json).

resource "random_password" "grafana_admin" {
  length  = 24
  special = false
}

resource "kubernetes_secret_v1" "grafana_admin" {
  metadata {
    name      = "grafana-admin"
    namespace = kubernetes_namespace_v1.supervision.metadata[0].name
  }

  data = {
    admin-user     = "admin"
    admin-password = random_password.grafana_admin.result
  }
}

locals {
  prometheus_datasource = [{ name = "DS_PROMETHEUS", value = "prometheus" }]
}

resource "helm_release" "grafana" {
  name       = "grafana"
  namespace  = kubernetes_namespace_v1.supervision.metadata[0].name
  repository = "https://grafana-community.github.io/helm-charts"
  chart      = "grafana"
  version    = var.grafana_chart_version
  timeout    = 600

  values = [yamlencode(merge(local.on_supervision_node, {
    admin = {
      existingSecret = kubernetes_secret_v1.grafana_admin.metadata[0].name
    }

    # Base SQLite et dashboards sur le volume hostPath ; initChownData (actif par défaut) le
    # donne à l'utilisateur de Grafana. Recreate : deux Grafana ne doivent pas ouvrir la même base.
    persistence = {
      enabled       = true
      existingClaim = kubernetes_persistent_volume_claim_v1.data["grafana"].metadata[0].name
    }
    deploymentStrategy = {
      type = "Recreate"
    }

    service = {
      type     = "NodePort"
      nodePort = var.grafana_node_port
    }

    resources = {
      requests = { cpu = "50m", memory = "192Mi" }
      limits   = { cpu = "1", memory = "512Mi" }
    }

    "grafana.ini" = {
      analytics = {
        reporting_enabled = false
        check_for_updates = false
      }
    }

    datasources = {
      "datasources.yaml" = {
        apiVersion = 1
        datasources = [
          {
            name      = "Prometheus"
            uid       = "prometheus"
            type      = "prometheus"
            access    = "proxy"
            url       = "http://prometheus-server.${var.namespace}.svc.cluster.local"
            isDefault = true
          },
          {
            name   = "Loki"
            uid    = "loki"
            type   = "loki"
            access = "proxy"
            url    = "http://loki.${var.namespace}.svc.cluster.local:3100"
          },
        ]
      }
    }

    dashboardProviders = {
      "dashboardproviders.yaml" = {
        apiVersion = 1
        providers = [{
          name            = "default"
          orgId           = 1
          folder          = "Supervision"
          type            = "file"
          disableDeletion = false
          editable        = true
          options = {
            path = "/var/lib/grafana/dashboards/default"
          }
        }]
      }
    }

    dashboards = {
      default = {
        pods = {
          json = file("${path.module}/dashboards/pods.json")
        }
        node-exporter-full = {
          gnetId   = 1860
          revision = 46
        }
        jvm-micrometer = {
          gnetId     = 4701
          revision   = 10
          datasource = local.prometheus_datasource
        }
        spring-boot = {
          gnetId     = 19004
          revision   = 1
          datasource = local.prometheus_datasource
        }
        logs-app = {
          gnetId     = 13639
          revision   = 2
          datasource = [{ name = "DS_LOKI", value = "loki" }]
        }
      }
    }
  }))]

  depends_on = [helm_release.prometheus, helm_release.loki]
}
