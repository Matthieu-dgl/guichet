# Déploiement Guichet avec Terraform

Cette configuration déploie les bases PostgreSQL (catalogue, réservation et paiement), les services
catalogue, réservation, paiement et notification, Mailpit et le front dans le cluster
Kubernetes déjà créé par Vagrant et Ansible. Elle ne crée pas le cluster ni les images Docker.

## Prérequis

- Cluster prêt et kubeconfig disponible dans `~/.kube/vagrant-prod.yaml`.
- Terraform 1.6+ et accès au cluster avec `kubectl`.
- Les images GHCR publiques arm64 définies par défaut :
  `ghcr.io/matthieu-dgl/guichet-catalogue:0.3.0`, `ghcr.io/matthieu-dgl/guichet-reservation:0.3.0`,
  `ghcr.io/matthieu-dgl/guichet-payment:0.2.0`, `ghcr.io/matthieu-dgl/guichet-notification:0.1.0`
  et `ghcr.io/matthieu-dgl/guichet-front:0.3.0`. Elles doivent être publiées avant
  `terraform apply` (voir ci-dessous) : la réservation (depuis 0.2.0) a besoin des services
  paiement et notification, et le front 0.3.0 d'une réservation 0.2.0 ou plus récente.
  Catalogue 0.3.0, réservation 0.3.0 et paiement 0.2.0 exposent `/actuator/prometheus`, collecté
  par Prometheus (voir [../supervision](../supervision/README.md)) grâce aux annotations des pods.
- Un compte Stripe : ses clés de **test** (`sk_test_…`, `pk_test_…`).
- Le nœud `worker1` doit rester disponible : les trois PostgreSQL utilisent un répertoire local de ce nœud,
  car le cluster n'a pas de provisionneur de volumes.

Pour reconstruire et republier les images avec un nouveau tag, depuis `PROD/` :

```bash
docker buildx build --platform linux/arm64 --push \
  -t ghcr.io/matthieu-dgl/guichet-catalogue:0.3.0 ./guichet/catalogue-service
docker buildx build --platform linux/arm64 --push \
  -t ghcr.io/matthieu-dgl/guichet-reservation:0.3.0 ./guichet/reservation-service
docker buildx build --platform linux/arm64 --push \
  -t ghcr.io/matthieu-dgl/guichet-payment:0.2.0 ./guichet/payment-service
docker buildx build --platform linux/arm64 --push \
  -t ghcr.io/matthieu-dgl/guichet-notification:0.1.0 ./guichet/notification-service
docker buildx build --platform linux/arm64 --push \
  -t ghcr.io/matthieu-dgl/guichet-front:0.3.0 ./guichet/front
```

Les images doivent être publiquement accessibles aux nœuds Kubernetes. Les identifiants d'un
registre privé ne sont pas gérés par cette configuration.

## Déployer

Depuis `PROD/terraform/`, les images ci-dessus sont utilisées par défaut. Fournir les mots de passe
des bases et les clés Stripe via l'environnement Terraform, jamais dans un fichier suivi par git.
Pour éviter l'historique du shell, les lire depuis les `.env.local` du dossier `guichet/` :

```bash
export TF_VAR_database_password='choisir-un-secret-fort'
export TF_VAR_reservation_database_password='choisir-un-autre-secret-fort'
export TF_VAR_payment_database_password='choisir-encore-un-autre-secret-fort'
export TF_VAR_stripe_secret_key="$(sed -n 's/^STRIPE_SECRET_KEY=//p' ../guichet/payment-service/.env.local)"
export TF_VAR_stripe_publishable_key="$(sed -n 's/^STRIPE_PUBLISHABLE_KEY=//p' ../guichet/front/.env.local)"

terraform init
terraform plan
terraform apply
```

Pour déployer un nouveau tag, remplacer les valeurs par défaut avec `TF_VAR_catalogue_image`,
`TF_VAR_reservation_image`, `TF_VAR_payment_image`, `TF_VAR_notification_image` et
`TF_VAR_front_image`.

L'URL du front est affichée par `terraform output front_url` (par défaut
`http://192.168.99.12:30080`). Le NodePort est accessible sur les adresses des nœuds ; les API du
catalogue et de la réservation restent internes au cluster et sont consommées côté serveur par le
front (la réservation appelle aussi le catalogue, le paiement et les notifications).

Les e-mails envoyés (confirmation, annulation, expiration) arrivent dans Mailpit, sans jamais
sortir du cluster : `terraform output mailpit_url` (par défaut `http://192.168.99.12:30025`).
Mailpit garde les messages dans son conteneur, sans volume : ils disparaissent quand son pod redémarre.

Stripe ne peut pas joindre le cluster : il n'y a pas de webhook. Le service réservation vérifie
lui-même les paiements au retour du client et toutes les 30 secondes.

Pour vérifier l'état :

```bash
kubectl --kubeconfig ~/.kube/vagrant-prod.yaml -n guichet get pods,services
```

## Données et état

Les bases stockent leurs données sur `worker1` : `/var/lib/guichet/postgres` (catalogue),
`/var/lib/guichet/reservation-postgres` (réservations) et `/var/lib/guichet/payment-postgres`
(paiements). Cette donnée survit
à la suppression des ressources Kubernetes par `terraform destroy`, mais pas à la perte de cette
VM ou de son disque. Sauvegarder ces répertoires avant de supprimer/recréer le nœud.

Les Secrets Kubernetes, les mots de passe et la clé secrète Stripe figurent dans l'état Terraform. Protéger le fichier
d'état local comme un secret, ne pas le committer et prévoir une sauvegarde sécurisée avant toute
utilisation d'un backend distant.
