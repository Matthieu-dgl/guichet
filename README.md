# PROD — cluster Kubernetes et applications Guichet

Tout ce qu'il faut pour monter un cluster Kubernetes de test sur VMware avec Vagrant et Ansible,
et les applications qui y seront déployées.

```
.
├── Vagrantfile        3 VM Debian 13 (arm64) : master1, worker1, worker2
├── ansible/           installation du cluster (containerd, kubeadm, Flannel)
├── guichet/           billetterie Guichet : catalogue, réservation, paiement (Stripe),
│                      notifications (Python, e-mails via Mailpit) + front
├── supervision/       Prometheus, Loki, Grafana et Vigie (tableau de bord maison)
└── terraform/         déploiement de Guichet dans le cluster
```

## Cluster

| Nœud    | IP            | Rôle          |
|---------|---------------|---------------|
| master1 | 192.168.99.11 | control-plane |
| worker1 | 192.168.99.12 | worker        |
| worker2 | 192.168.99.13 | worker        |

Kubernetes 1.37 (`ansible/group_vars/all.yml`), containerd, Flannel (`10.244.0.0/16`).

```bash
vagrant up
cd ansible && ansible-playbook site.yml
```

Le playbook copie le kubeconfig admin dans `~/.kube/vagrant-prod.yaml` sur la machine hôte
(Freelens le détecte automatiquement) :

```bash
export KUBECONFIG=~/.kube/vagrant-prod.yaml
kubectl get nodes
```

## Applications

Voir [guichet/README.md](guichet/README.md).

## Déploiement des applications

Après la création du cluster et du kubeconfig, Terraform peut déployer les bases PostgreSQL, les
services catalogue, réservation, paiement et notification, Mailpit et le front :

```bash
cd terraform
terraform init
```

La publication des images arm64 et les variables requises sont décrites dans
[terraform/README.md](terraform/README.md).

## Supervision

Métriques (Prometheus), logs des pods (Loki + Alloy), Grafana et Vigie, le tableau de bord maison,
se déploient à part, dans le namespace `supervision` : voir [supervision/README.md](supervision/README.md).

| Interface  | URL                          |
|------------|------------------------------|
| Vigie      | http://192.168.99.13:30300   |
| Grafana    | http://192.168.99.13:30030   |
| Prometheus | http://192.168.99.13:30090   |

```bash
cd supervision
terraform init
terraform apply
```
