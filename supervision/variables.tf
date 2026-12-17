variable "kubeconfig_path" {
  description = "Chemin du kubeconfig du cluster Vagrant."
  type        = string
  default     = "~/.kube/vagrant-prod.yaml"
}

variable "namespace" {
  description = "Namespace Kubernetes de la supervision."
  type        = string
  default     = "supervision"
}

variable "prometheus_chart_version" {
  description = "Version du chart Helm prometheus-community/prometheus (Prometheus v3.17.0)."
  type        = string
  default     = "31.3.1"
}

variable "prometheus_node" {
  description = "Nœud qui héberge Prometheus et son stockage local (worker1 porte déjà les bases Guichet)."
  type        = string
  default     = "worker2"
}

variable "prometheus_host_path" {
  description = "Répertoire des données Prometheus sur prometheus_node."
  type        = string
  default     = "/var/lib/supervision/prometheus"
}

variable "prometheus_storage_size" {
  description = "Taille déclarée du volume (indicative pour un hostPath : non appliquée par Kubernetes)."
  type        = string
  default     = "5Gi"
}

variable "prometheus_retention" {
  description = "Durée de conservation des métriques."
  type        = string
  default     = "7d"
}

variable "prometheus_retention_size" {
  description = "Taille maximale de la base de métriques, au-delà les plus anciennes sont supprimées."
  type        = string
  default     = "4GB"
}

variable "prometheus_node_port" {
  description = "NodePort de l'interface web Prometheus."
  type        = number
  default     = 30090
}

variable "prometheus_node_ip" {
  description = "Adresse du nœud utilisée pour former l'URL de Prometheus."
  type        = string
  default     = "192.168.99.13"
}

variable "init_image" {
  description = "Image de l'init container qui donne le répertoire de données à Prometheus."
  type        = string
  default     = "busybox:1.37"
}
