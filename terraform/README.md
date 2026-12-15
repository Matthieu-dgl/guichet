# Déploiement Guichet avec Terraform

Cette configuration déploie les bases PostgreSQL (catalogue et réservation), les services
catalogue et réservation et le front dans le cluster
Kubernetes déjà créé par Vagrant et Ansible. Elle ne crée pas le cluster ni les images Docker.

## Prérequis

- Cluster prêt et kubeconfig disponible dans `~/.kube/vagrant-prod.yaml`.
- Terraform 1.6+ et accès au cluster avec `kubectl`.
- Les images GHCR publiques arm64 définies par défaut :
  `ghcr.io/matthieu-dgl/guichet-catalogue:0.2.0`, `ghcr.io/matthieu-dgl/guichet-reservation:0.1.0`
  et `ghcr.io/matthieu-dgl/guichet-front:0.2.0`. Elles doivent être publiées avant
  `terraform apply` (voir ci-dessous) : la réservation a besoin du catalogue 0.2.0
  (`GET /api/v1/performances/{id}`) et du front 0.2.0.
- Le nœud `worker1` doit rester disponible : les deux PostgreSQL utilisent un répertoire local de ce nœud,
  car le cluster n'a pas de provisionneur de volumes.

Pour reconstruire et republier les images avec un nouveau tag, depuis `PROD/` :

```bash
docker buildx build --platform linux/arm64 --push \
  -t ghcr.io/matthieu-dgl/guichet-catalogue:0.2.0 ./guichet/catalogue-service
docker buildx build --platform linux/arm64 --push \
  -t ghcr.io/matthieu-dgl/guichet-reservation:0.1.0 ./guichet/reservation-service
docker buildx build --platform linux/arm64 --push \
  -t ghcr.io/matthieu-dgl/guichet-front:0.2.0 ./guichet/front
```

Les images doivent être publiquement accessibles aux nœuds Kubernetes. Les identifiants d'un
registre privé ne sont pas gérés par cette configuration.

## Déployer

Depuis `PROD/terraform/`, les images ci-dessus sont utilisées par défaut. Fournir les mots de passe
des deux bases via l'environnement Terraform pour éviter de les ajouter à l'historique de commandes :

```bash
export TF_VAR_database_password='choisir-un-secret-fort'
export TF_VAR_reservation_database_password='choisir-un-autre-secret-fort'

terraform init
terraform plan
terraform apply
```

Pour déployer un nouveau tag, remplacer les valeurs par défaut avec `TF_VAR_catalogue_image`,
`TF_VAR_reservation_image` et `TF_VAR_front_image`.

L'URL du front est affichée par `terraform output front_url` (par défaut
`http://192.168.99.12:30080`). Le NodePort est accessible sur les adresses des nœuds ; les API du
catalogue et de la réservation restent internes au cluster et sont consommées côté serveur par le
front (la réservation appelle aussi le catalogue).

Pour vérifier l'état :

```bash
kubectl --kubeconfig ~/.kube/vagrant-prod.yaml -n guichet get pods,services
```

## Données et état

Les bases stockent leurs données sur `worker1` : `/var/lib/guichet/postgres` (catalogue) et
`/var/lib/guichet/reservation-postgres` (réservations). Cette donnée survit
à la suppression des ressources Kubernetes par `terraform destroy`, mais pas à la perte de cette
VM ou de son disque. Sauvegarder ces répertoires avant de supprimer/recréer le nœud.

Les Secrets Kubernetes et les mots de passe figurent dans l'état Terraform. Protéger le fichier
d'état local comme un secret, ne pas le committer et prévoir une sauvegarde sécurisée avant toute
utilisation d'un backend distant.
