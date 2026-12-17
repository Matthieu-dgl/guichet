# Supervision avec Prometheus

Cette configuration Terraform installe Prometheus dans le namespace `supervision` du cluster, avec le
chart Helm [`prometheus-community/prometheus`](https://github.com/prometheus-community/helm-charts/tree/main/charts/prometheus)
(version `31.3.1`, Prometheus `v3.17.0`). Elle est indépendante du déploiement de Guichet
(`../terraform`) : pas besoin des mots de passe ni des clés Stripe pour l'appliquer.

Composants installés :

| Composant          | Rôle                                                               | Où                 |
|--------------------|--------------------------------------------------------------------|--------------------|
| prometheus-server  | collecte et stockage des métriques, interface web                  | `worker2`          |
| node-exporter      | métriques système des VM (CPU, mémoire, disque, réseau)            | les 3 nœuds        |
| kube-state-metrics | état des objets Kubernetes (pods, deployments, redémarrages, …)    | un worker          |

Alertmanager et Pushgateway sont désactivés pour économiser la mémoire des workers (2 Go chacun).

Prometheus collecte aussi l'API server et les kubelets/cAdvisor (CPU et mémoire de chaque conteneur),
et découvre automatiquement les pods et services annotés `prometheus.io/scrape: "true"`.

## Déployer

Cluster prêt et kubeconfig dans `~/.kube/vagrant-prod.yaml`, puis depuis `PROD/supervision/` :

```bash
terraform init
terraform plan
terraform apply
```

Le provider Helm télécharge lui-même le chart : la commande `helm` n'est pas nécessaire.

```bash
terraform output prometheus_url   # http://192.168.99.13:30090 par défaut
kubectl --kubeconfig ~/.kube/vagrant-prod.yaml -n supervision get pods
```

Dans l'interface, **Status → Target health** liste les cibles collectées. Quelques requêtes pour
commencer :

```promql
# CPU utilisé par nœud (en cœurs)
sum by (instance) (rate(node_cpu_seconds_total{mode!="idle"}[5m]))

# Mémoire disponible par nœud
node_memory_MemAvailable_bytes

# Mémoire des conteneurs Guichet
sum by (pod) (container_memory_working_set_bytes{namespace="guichet", container!=""})

# Redémarrages de conteneurs
kube_pod_container_status_restarts_total{namespace="guichet"}
```

## Données

Les métriques sont stockées sur `worker2` dans `/var/lib/supervision/prometheus` (volume hostPath, le
cluster n'ayant pas de provisionneur), conservées 7 jours dans la limite de 4 Go. Le volume est en
`Retain` : les données survivent à `terraform destroy`, pas à la perte de la VM.

## Métriques des applications Guichet

Les services catalogue, réservation et paiement (Spring Boot) exposent `/actuator/prometheus` via
`micrometer-registry-prometheus`. Leurs pods portent dans `../terraform` les annotations suivantes,
qui les font découvrir par le job `kubernetes-pods` :

```hcl
annotations = {
  "prometheus.io/scrape" = "true"
  "prometheus.io/path"   = "/actuator/prometheus"
  "prometheus.io/port"   = "8080"
}
```

```promql
# Requêtes HTTP par service et statut
sum by (app, status) (rate(http_server_requests_seconds_count{namespace="guichet"}[5m]))

# Heap JVM utilisée
sum by (app) (jvm_memory_used_bytes{namespace="guichet", area="heap"})
```

Le service notification (Python) et le front n'exposent pas encore de métriques.
