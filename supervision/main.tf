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
    random = {
      source  = "hashicorp/random"
      version = "~> 3.9"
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

locals {
  # Loki, Alloy et Grafana tournent sur le control-plane : les workers (2 Go) sont presque pleins
  # avec Guichet, alors que master1 (4 Go) est quasiment vide. On tolère donc son taint.
  on_supervision_node = {
    nodeSelector = {
      "kubernetes.io/hostname" = var.supervision_node
    }
    tolerations = [{
      key      = "node-role.kubernetes.io/control-plane"
      operator = "Exists"
      effect   = "NoSchedule"
    }]
  }

  # Le cluster n'a pas de provisionneur : un PV hostPath par composant, sur un nœud fixe, et un
  # PVC lié à ce PV. Le nom du PVC est celui qu'attend chaque chart.
  volumes = {
    prometheus = {
      node  = var.prometheus_node
      path  = var.prometheus_host_path
      size  = var.prometheus_storage_size
      claim = "prometheus-data"
    }
    loki = {
      node = var.supervision_node
      path = var.loki_host_path
      size = var.loki_storage_size
      # Nom du PVC créé par le volumeClaimTemplate du StatefulSet loki : on le crée d'avance
      claim = "storage-loki-0"
    }
    grafana = {
      node  = var.supervision_node
      path  = var.grafana_host_path
      size  = "1Gi"
      claim = "grafana-data"
    }
  }
}

resource "kubernetes_persistent_volume_v1" "data" {
  for_each = local.volumes

  metadata {
    name = "${each.key}-data"
  }

  spec {
    capacity = {
      storage = each.value.size
    }
    access_modes                     = ["ReadWriteOnce"]
    persistent_volume_reclaim_policy = "Retain"
    storage_class_name               = ""

    persistent_volume_source {
      host_path {
        path = each.value.path
        type = "DirectoryOrCreate"
      }
    }

    node_affinity {
      required {
        node_selector_term {
          match_expressions {
            key      = "kubernetes.io/hostname"
            operator = "In"
            values   = [each.value.node]
          }
        }
      }
    }
  }
}

resource "kubernetes_persistent_volume_claim_v1" "data" {
  for_each = local.volumes

  metadata {
    name      = each.value.claim
    namespace = kubernetes_namespace_v1.supervision.metadata[0].name
  }

  spec {
    access_modes       = ["ReadWriteOnce"]
    storage_class_name = ""
    volume_name        = kubernetes_persistent_volume_v1.data[each.key].metadata[0].name

    resources {
      requests = {
        storage = each.value.size
      }
    }
  }
}

moved {
  from = kubernetes_persistent_volume_v1.prometheus
  to   = kubernetes_persistent_volume_v1.data["prometheus"]
}

moved {
  from = kubernetes_persistent_volume_claim_v1.prometheus
  to   = kubernetes_persistent_volume_claim_v1.data["prometheus"]
}
