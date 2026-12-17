output "prometheus_url" {
  description = "Interface web Prometheus sur le réseau privé Vagrant."
  value       = "http://${var.prometheus_node_ip}:${var.prometheus_node_port}"
}

output "prometheus_service" {
  description = "Adresse interne Kubernetes de Prometheus (pour Grafana par exemple)."
  value       = "http://prometheus-server.${var.namespace}.svc.cluster.local"
}
