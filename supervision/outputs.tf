output "prometheus_url" {
  description = "Interface web Prometheus sur le réseau privé Vagrant."
  value       = "http://${var.node_ip}:${var.prometheus_node_port}"
}

output "prometheus_service" {
  description = "Adresse interne Kubernetes de Prometheus."
  value       = "http://prometheus-server.${var.namespace}.svc.cluster.local"
}

output "loki_service" {
  description = "Adresse interne Kubernetes de Loki (API de requête et de push)."
  value       = "http://loki.${var.namespace}.svc.cluster.local:3100"
}

output "grafana_url" {
  description = "Interface web Grafana sur le réseau privé Vagrant (utilisateur admin)."
  value       = "http://${var.node_ip}:${var.grafana_node_port}"
}

output "grafana_admin_password" {
  description = "Mot de passe de l'utilisateur admin de Grafana : terraform output -raw grafana_admin_password"
  value       = random_password.grafana_admin.result
  sensitive   = true
}

output "vigie_url" {
  description = "Vigie, le tableau de bord maison (Prometheus + Loki)."
  value       = "http://${var.node_ip}:${var.vigie_node_port}"
}
