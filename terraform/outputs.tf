output "front_url" {
  description = "URL du front sur le réseau privé Vagrant."
  value       = "http://${var.front_node_ip}:${kubernetes_service_v1.front.spec[0].port[0].node_port}"
}

output "catalogue_service" {
  description = "Adresse interne Kubernetes du catalogue."
  value       = "http://${kubernetes_service_v1.catalogue.metadata[0].name}.${var.namespace}.svc.cluster.local:8080"
}

output "reservation_service" {
  description = "Adresse interne Kubernetes du service réservation."
  value       = "http://${kubernetes_service_v1.reservation.metadata[0].name}.${var.namespace}.svc.cluster.local:8081"
}
