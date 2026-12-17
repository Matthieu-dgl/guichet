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
        existingClaim = kubernetes_persistent_volume_claim_v1.data["prometheus"].metadata[0].name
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

    # Les dashboards Grafana JVM et Spring Boot filtrent sur le label `application` :
    # on le recopie depuis le label `app` des pods (catalogue, reservation, payment).
    scrapeConfigs = {
      kubernetes-pods = {
        post_relabel_configs = yamlencode([{
          source_labels = ["__meta_kubernetes_pod_label_app"]
          regex         = "(.+)"
          target_label  = "application"
        }])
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
