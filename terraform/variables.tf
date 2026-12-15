variable "kubeconfig_path" {
  description = "Chemin du kubeconfig du cluster Vagrant."
  type        = string
  default     = "~/.kube/vagrant-prod.yaml"
}

variable "namespace" {
  description = "Namespace Kubernetes des composants Guichet."
  type        = string
  default     = "guichet"
}

variable "catalogue_image" {
  description = "Image arm64 du service catalogue, publiée dans un registre accessible au cluster."
  type        = string
  default     = "ghcr.io/matthieu-dgl/guichet-catalogue:0.2.0"
}

variable "front_image" {
  description = "Image arm64 du front, publiée dans un registre accessible au cluster."
  type        = string
  default     = "ghcr.io/matthieu-dgl/guichet-front:0.2.0"
}

variable "reservation_image" {
  description = "Image arm64 du service réservation, publiée dans un registre accessible au cluster."
  type        = string
  default     = "ghcr.io/matthieu-dgl/guichet-reservation:0.1.0"
}

variable "database_image" {
  description = "Image PostgreSQL."
  type        = string
  default     = "postgres:18-alpine"
}

variable "database_name" {
  description = "Nom de la base catalogue."
  type        = string
  default     = "catalogue"
}

variable "database_username" {
  description = "Utilisateur de la base catalogue."
  type        = string
  default     = "catalogue"
}

variable "database_password" {
  description = "Mot de passe de la base catalogue."
  type        = string
  sensitive   = true
}

variable "database_node" {
  description = "Nom Kubernetes du nœud qui héberge le stockage local PostgreSQL."
  type        = string
  default     = "worker1"
}

variable "database_host_path" {
  description = "Chemin persistant PostgreSQL sur database_node."
  type        = string
  default     = "/var/lib/guichet/postgres"
}

variable "reservation_database_name" {
  description = "Nom de la base réservation."
  type        = string
  default     = "reservation"
}

variable "reservation_database_username" {
  description = "Utilisateur de la base réservation."
  type        = string
  default     = "reservation"
}

variable "reservation_database_password" {
  description = "Mot de passe de la base réservation."
  type        = string
  sensitive   = true
}

variable "reservation_database_host_path" {
  description = "Chemin persistant PostgreSQL de la base réservation sur database_node."
  type        = string
  default     = "/var/lib/guichet/reservation-postgres"
}

variable "front_node_port" {
  description = "NodePort HTTP du front."
  type        = number
  default     = 30080
}

variable "front_node_ip" {
  description = "Adresse du nœud utilisée pour former l'URL publique du front."
  type        = string
  default     = "192.168.99.12"
}
