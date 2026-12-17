terraform {
  required_version = ">= 1.6.0"

  required_providers {
    kubernetes = {
      source  = "hashicorp/kubernetes"
      version = "~> 2.35"
    }
    helm = {
      source  = "hashicorp/helm"
      version = "~> 3.1"
    }
  }
}

provider "kubernetes" {
  config_path = pathexpand(var.kubeconfig_path)
}

provider "helm" {
  kubernetes = {
    config_path = pathexpand(var.kubeconfig_path)
  }
}

resource "kubernetes_namespace_v1" "supervision" {
  metadata {
    name = var.namespace
  }
}

# --- Stockage : le cluster n'a pas de provisionneur, on fournit un PV hostPath sur un nœud fixe ---

resource "kubernetes_persistent_volume_v1" "prometheus" {
  metadata {
    name = "prometheus-data"
  }

  spec {
    capacity = {
      storage = var.prometheus_storage_size
    }
    access_modes                     = ["ReadWriteOnce"]
    persistent_volume_reclaim_policy = "Retain"
    storage_class_name               = ""

    persistent_volume_source {
      host_path {
        path = var.prometheus_host_path
        type = "DirectoryOrCreate"
      }
    }

    node_affinity {
      required {
        node_selector_term {
          match_expressions {
            key      = "kubernetes.io/hostname"
            operator = "In"
            values   = [var.prometheus_node]
          }
        }
      }
    }
  }
}

resource "kubernetes_persistent_volume_claim_v1" "prometheus" {
  metadata {
    name      = "prometheus-data"
    namespace = kubernetes_namespace_v1.supervision.metadata[0].name
  }

  spec {
    access_modes       = ["ReadWriteOnce"]
    storage_class_name = ""
    volume_name        = kubernetes_persistent_volume_v1.prometheus.metadata[0].name

    resources {
      requests = {
        storage = var.prometheus_storage_size
      }
    }
  }
}

# --- Prometheus (chart prometheus-community/prometheus) ---
# Serveur Prometheus + node-exporter (métriques des 3 VM) + kube-state-metrics (état des objets
# Kubernetes). Alertmanager et Pushgateway sont désactivés : les workers n'ont que 2 Go de RAM.

resource "helm_release" "prometheus" {
  name       = "prometheus"
  namespace  = kubernetes_namespace_v1.supervision.metadata[0].name
  repository = "https://prometheus-community.github.io/helm-charts"
  chart      = "prometheus"
  version    = var.prometheus_chart_version

  # Le premier démarrage tire plusieurs images sur des VM modestes
  timeout = 600

  values = [yamlencode({
    server = {
      nodeSelector = {
        "kubernetes.io/hostname" = var.prometheus_node
      }

      retention     = var.prometheus_retention
      retentionSize = var.prometheus_retention_size

      persistentVolume = {
        enabled       = true
        existingClaim = kubernetes_persistent_volume_claim_v1.prometheus.metadata[0].name
      }

      # hostPath est créé par root : fsGroup ne s'y applique pas, on donne le répertoire à
      # l'utilisateur de Prometheus (65534) avant son démarrage.
      extraInitContainers = [{
        name    = "fix-permissions"
        image   = var.init_image
        command = ["sh", "-c", "chown -R 65534:65534 /data"]
        securityContext = {
          runAsUser    = 0
          runAsNonRoot = false
        }
        volumeMounts = [{
          name      = "storage-volume"
          mountPath = "/data"
        }]
      }]

      service = {
        type     = "NodePort"
        nodePort = var.prometheus_node_port
      }

      resources = {
        requests = { cpu = "100m", memory = "384Mi" }
        limits   = { cpu = "1", memory = "1Gi" }
      }
    }

    configmapReload = {
      prometheus = {
        resources = {
          requests = { cpu = "5m", memory = "16Mi" }
          limits   = { cpu = "50m", memory = "32Mi" }
        }
      }
    }

    alertmanager = {
      enabled = false
    }

    prometheus-pushgateway = {
      enabled = false
    }

    kube-state-metrics = {
      resources = {
        requests = { cpu = "10m", memory = "48Mi" }
        limits   = { cpu = "200m", memory = "128Mi" }
      }
    }

    prometheus-node-exporter = {
      resources = {
        requests = { cpu = "10m", memory = "24Mi" }
        limits   = { cpu = "200m", memory = "64Mi" }
      }
    }
  })]
}
