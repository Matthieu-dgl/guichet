# --- Alloy (chart grafana/alloy) : collecte des logs de tous les pods vers Loki ---
# Une seule instance (Deployment) lit les logs via l'API Kubernetes (loki.source.kubernetes),
# comme `kubectl logs` : pas de DaemonSet ni d'accès aux fichiers des nœuds, donc rien à placer
# sur les workers déjà pleins. Suffisant pour un petit cluster.

locals {
  alloy_config = <<-EOT
    discovery.kubernetes "pods" {
      role = "pod"
    }

    discovery.relabel "pods" {
      targets = discovery.kubernetes.pods.targets

      // Pods terminés : plus de logs à suivre
      rule {
        source_labels = ["__meta_kubernetes_pod_phase"]
        regex         = "Pending|Succeeded|Failed|Completed"
        action        = "drop"
      }

      rule {
        source_labels = ["__meta_kubernetes_namespace"]
        target_label  = "namespace"
      }
      rule {
        source_labels = ["__meta_kubernetes_pod_name"]
        target_label  = "pod"
      }
      rule {
        source_labels = ["__meta_kubernetes_pod_container_name"]
        target_label  = "container"
      }
      rule {
        source_labels = ["__meta_kubernetes_pod_node_name"]
        target_label  = "node"
      }

      // app : label `app` des pods Guichet, sinon app.kubernetes.io/name, sinon le conteneur
      rule {
        source_labels = ["__meta_kubernetes_pod_container_name"]
        target_label  = "app"
      }
      rule {
        source_labels = ["__meta_kubernetes_pod_label_app_kubernetes_io_name"]
        regex         = "(.+)"
        target_label  = "app"
      }
      rule {
        source_labels = ["__meta_kubernetes_pod_label_app"]
        regex         = "(.+)"
        target_label  = "app"
      }

      // job = namespace/app, la convention reprise par les dashboards de logs
      rule {
        source_labels = ["namespace", "app"]
        separator     = "/"
        target_label  = "job"
      }
    }

    loki.source.kubernetes "pods" {
      targets    = discovery.relabel.pods.output
      forward_to = [loki.write.default.receiver]
    }

    loki.write "default" {
      endpoint {
        url = "http://loki.${var.namespace}.svc.cluster.local:3100/loki/api/v1/push"
      }
    }
  EOT
}

resource "helm_release" "alloy" {
  name       = "alloy"
  namespace  = kubernetes_namespace_v1.supervision.metadata[0].name
  repository = "https://grafana.github.io/helm-charts"
  chart      = "alloy"
  version    = var.alloy_chart_version
  timeout    = 600

  values = [yamlencode({
    alloy = {
      configMap = {
        content = local.alloy_config
      }
      enableReporting = false
      resources = {
        requests = { cpu = "50m", memory = "128Mi" }
        limits   = { cpu = "500m", memory = "512Mi" }
      }
    }

    controller = merge(local.on_supervision_node, {
      type     = "deployment"
      replicas = 1
    })

    # Pas de CRD PodLogs ni d'opérateur : la configuration est entièrement dans alloy_config
    crds = {
      create = false
    }

    # Droits limités à ce dont la collecte a besoin (le chart lit aussi secrets et configmaps par défaut).
    # Le template concatène les deux listes dans le même ClusterRole : aucune ne doit être vide.
    rbac = {
      rules = [{
        apiGroups = [""]
        resources = ["pods", "pods/log"]
        verbs     = ["get", "list", "watch"]
      }]
      clusterRules = [{
        apiGroups = [""]
        resources = ["namespaces"]
        verbs     = ["get", "list", "watch"]
      }]
    }
  })]

  depends_on = [helm_release.loki]
}
