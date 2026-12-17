# --- Loki (chart grafana-community/loki), mode monolithique ---
# Un seul processus, index et chunks sur le système de fichiers (volume hostPath de master1).
# Les caches memcached, la passerelle nginx, le canary et les tests du chart sont désactivés :
# inutiles pour un seul nœud Loki et coûteux en mémoire.

resource "helm_release" "loki" {
  name       = "loki"
  namespace  = kubernetes_namespace_v1.supervision.metadata[0].name
  repository = "https://grafana-community.github.io/helm-charts"
  chart      = "loki"
  version    = var.loki_chart_version
  timeout    = 600

  values = [yamlencode({
    deploymentMode = "Monolithic"

    loki = {
      # Un seul locataire : pas d'en-tête X-Scope-OrgID à fournir
      auth_enabled = false

      commonConfig = {
        replication_factor = 1
      }

      storage = {
        type = "filesystem"
      }

      schemaConfig = {
        configs = [{
          from         = "2026-12-01"
          store        = "tsdb"
          object_store = "filesystem"
          schema       = "v13"
          index = {
            prefix = "index_"
            period = "24h"
          }
        }]
      }

      # Suppression des logs plus vieux que loki_retention par le compacteur
      limits_config = {
        retention_period = var.loki_retention
      }
      compactor = {
        retention_enabled    = true
        delete_request_store = "filesystem"
      }
    }

    singleBinary = merge(local.on_supervision_node, {
      replicas = 1

      persistence = {
        enabled      = true
        storageClass = "-"
        size         = var.loki_storage_size
      }

      # Le volume hostPath appartient à root : on le donne à l'utilisateur de Loki (10001)
      initContainers = [{
        name    = "fix-permissions"
        image   = var.init_image
        command = ["sh", "-c", "chown -R 10001:10001 /var/loki"]
        securityContext = {
          runAsUser    = 0
          runAsNonRoot = false
        }
        volumeMounts = [{
          name      = "storage"
          mountPath = "/var/loki"
        }]
      }]

      resources = {
        requests = { cpu = "100m", memory = "256Mi" }
        limits   = { cpu = "1", memory = "1Gi" }
      }
    })

    # Les modes « simple scalable » et distribué ont des réplicas par défaut : à zéro en monolithique
    backend        = { replicas = 0 }
    read           = { replicas = 0 }
    write          = { replicas = 0 }
    ingester       = { replicas = 0 }
    querier        = { replicas = 0 }
    queryFrontend  = { replicas = 0 }
    queryScheduler = { replicas = 0 }
    distributor    = { replicas = 0 }
    compactor      = { replicas = 0 }
    indexGateway   = { replicas = 0 }
    bloomGateway   = { replicas = 0 }

    gateway      = { enabled = false }
    chunksCache  = { enabled = false }
    resultsCache = { enabled = false }
    lokiCanary   = { enabled = false }
    test         = { enabled = false }

    sidecar = {
      rules = { enabled = false }
    }
  })]

  depends_on = [kubernetes_persistent_volume_claim_v1.data]
}
