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
  default     = "ghcr.io/matthieu-dgl/guichet-catalogue:0.3.0"
}

variable "front_image" {
  description = "Image arm64 du front, publiée dans un registre accessible au cluster."
  type        = string
  default     = "ghcr.io/matthieu-dgl/guichet-front:0.3.0"
}

variable "reservation_image" {
  description = "Image arm64 du service réservation, publiée dans un registre accessible au cluster."
  type        = string
  default     = "ghcr.io/matthieu-dgl/guichet-reservation:0.3.0"
}

variable "payment_image" {
  description = "Image arm64 du service paiement, publiée dans un registre accessible au cluster."
  type        = string
  default     = "ghcr.io/matthieu-dgl/guichet-payment:0.2.0"
}

variable "notification_image" {
  description = "Image arm64 du service notification (Python), publiée dans un registre accessible au cluster."
  type        = string
  default     = "ghcr.io/matthieu-dgl/guichet-notification:0.1.0"
}

variable "mailpit_image" {
  description = "Image Mailpit : serveur SMTP de test qui capture tous les e-mails envoyés."
  type        = string
  default     = "axllent/mailpit:v1.27"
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

variable "payment_database_name" {
  description = "Nom de la base paiement."
  type        = string
  default     = "payment"
}

variable "payment_database_username" {
  description = "Utilisateur de la base paiement."
  type        = string
  default     = "payment"
}

variable "payment_database_password" {
  description = "Mot de passe de la base paiement."
  type        = string
  sensitive   = true
}

variable "payment_database_host_path" {
  description = "Chemin persistant PostgreSQL de la base paiement sur database_node."
  type        = string
  default     = "/var/lib/guichet/payment-postgres"
}

variable "stripe_secret_key" {
  description = "Clé secrète Stripe (sk_test_… en test), à fournir par TF_VAR_stripe_secret_key."
  type        = string
  sensitive   = true

  validation {
    condition     = can(regex("^(sk|rk)_(test|live)_", var.stripe_secret_key))
    error_message = "stripe_secret_key doit être une clé secrète Stripe (sk_test_… ou rk_test_…)."
  }
}

variable "stripe_publishable_key" {
  description = "Clé publiable Stripe (pk_test_… en test). Vide : le front indique que le paiement n'est pas configuré."
  type        = string
  default     = ""

  validation {
    condition     = var.stripe_publishable_key == "" || can(regex("^pk_(test|live)_", var.stripe_publishable_key))
    error_message = "stripe_publishable_key doit commencer par pk_test_ ou pk_live_."
  }
}

variable "mail_from" {
  description = "Expéditeur des e-mails de réservation."
  type        = string
  default     = "Guichet <billetterie@guichet.local>"
}

variable "mailpit_node_port" {
  description = "NodePort de l'interface web Mailpit (boîte de réception de test)."
  type        = number
  default     = 30025
}
