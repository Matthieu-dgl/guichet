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

variable "node_ip" {
  description = "Adresse d'un nœud pour former les URL NodePort (tous les nœuds conviennent)."
  type        = string
  default     = "192.168.99.13"
}

variable "init_image" {
  description = "Image des init containers qui donnent les répertoires hostPath aux utilisateurs des applications."
  type        = string
  default     = "busybox:1.37"
}

variable "supervision_node" {
  description = "Nœud de Loki, Alloy et Grafana, avec leurs données (le control-plane, seul nœud avec de la mémoire libre)."
  type        = string
  default     = "master1"
}

# --- Prometheus ---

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

# --- Loki et Alloy ---

variable "loki_chart_version" {
  description = "Version du chart Helm grafana-community/loki (Loki 3.7.11)."
  type        = string
  default     = "22.3.0"
}

variable "loki_host_path" {
  description = "Répertoire des données Loki sur supervision_node."
  type        = string
  default     = "/var/lib/supervision/loki"
}

variable "loki_storage_size" {
  description = "Taille déclarée du volume Loki (indicative pour un hostPath)."
  type        = string
  default     = "5Gi"
}

variable "loki_retention" {
  description = "Durée de conservation des logs (format Loki, en heures)."
  type        = string
  default     = "168h"
}

variable "alloy_chart_version" {
  description = "Version du chart Helm grafana/alloy (Alloy v1.23.0)."
  type        = string
  default     = "1.17.0"
}

# --- Grafana ---

variable "grafana_chart_version" {
  description = "Version du chart Helm grafana-community/grafana (Grafana 13.4.0)."
  type        = string
  default     = "15.3.0"
}

variable "grafana_host_path" {
  description = "Répertoire des données Grafana (base SQLite, dashboards) sur supervision_node."
  type        = string
  default     = "/var/lib/supervision/grafana"
}

variable "grafana_node_port" {
  description = "NodePort de l'interface web Grafana."
  type        = number
  default     = 30030
}

# --- Vigie (tableau de bord maison) ---

variable "vigie_image" {
  description = "Image arm64 de Vigie, construite depuis ./vigie et publiée dans un registre accessible au cluster."
  type        = string
  default     = "ghcr.io/matthieu-dgl/guichet-vigie:0.2.1"
}

variable "vigie_node_port" {
  description = "NodePort de Vigie."
  type        = number
  default     = 30300
}

variable "vigie_control_namespaces" {
  description = "Namespaces dont Vigie peut démarrer, arrêter, redémarrer et mettre à l'échelle les workloads."
  type        = list(string)
  default     = ["guichet"]
}
