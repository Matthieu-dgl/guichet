# Supervision : Prometheus, Loki, Grafana et Vigie

Cette configuration Terraform installe la supervision du cluster dans le namespace `supervision` :
métriques (Prometheus), logs des pods (Loki + Alloy), tableaux de bord (Grafana) et Vigie, le tableau
de bord maison. Elle est indépendante du déploiement de Guichet (`../terraform`) : pas besoin des mots
de passe ni des clés Stripe pour l'appliquer.

| Composant          | Rôle                                                            | Chart / source                         | Où          |
|--------------------|-----------------------------------------------------------------|----------------------------------------|-------------|
| prometheus-server  | collecte et stockage des métriques                              | `prometheus-community/prometheus` 31.3.1 | `worker2`   |
| node-exporter      | métriques système des VM (CPU, mémoire, disque, réseau)         | (sous-chart)                           | les 3 nœuds |
| kube-state-metrics | état des objets Kubernetes (pods, redémarrages, …)              | (sous-chart)                           | un worker   |
| loki               | stockage et requêtes des logs, mode monolithique                | `grafana-community/loki` 22.3.0        | `master1`   |
| alloy              | lit les logs de tous les pods via l'API Kubernetes, les pousse à Loki | `grafana/alloy` 1.17.0           | `master1`   |
| grafana            | tableaux de bord, exploration des métriques et des logs        | `grafana-community/grafana` 15.3.0     | `master1`   |
| vigie              | tableau de bord maison (SvelteKit), voir [vigie/](vigie/README.md) | `ghcr.io/matthieu-dgl/guichet-vigie`   | `master1`   |

**Placement.** Les workers (2 Go) sont presque pleins avec Guichet : Loki, Alloy, Grafana et Vigie
tournent sur le control-plane `master1` (4 Go, quasiment vide), en tolérant son taint. Alertmanager,
Pushgateway, les caches memcached et la passerelle de Loki sont désactivés pour la même raison.

**Collecte des logs.** Une seule instance d'Alloy suit les logs via l'API Kubernetes (comme
`kubectl logs`) : pas de DaemonSet ni d'accès aux fichiers des nœuds. Chaque flux porte les labels
`namespace`, `pod`, `container`, `node`, `app` (label `app` du pod, sinon `app.kubernetes.io/name`,
sinon le conteneur) et `job` (`namespace/app`).

## Déployer

Cluster prêt et kubeconfig dans `~/.kube/vagrant-prod.yaml`, puis depuis `PROD/supervision/` :

```bash
terraform init
terraform plan
terraform apply
```

Le provider Helm télécharge lui-même les charts : la commande `helm` n'est pas nécessaire. Si un
téléchargement échoue (« Error locating chart »), relancer `terraform apply`.

```bash
terraform output vigie_url        # http://192.168.99.13:30300
terraform output grafana_url      # http://192.168.99.13:30030 (utilisateur admin)
terraform output -raw grafana_admin_password
terraform output prometheus_url   # http://192.168.99.13:30090
kubectl --kubeconfig ~/.kube/vagrant-prod.yaml -n supervision get pods
```

Le mot de passe admin de Grafana est généré par Terraform (`random_password`) : il figure dans l'état
Terraform local, qui n'est pas versionné.

## Grafana

Sources de données provisionnées : **Prometheus** (par défaut) et **Loki**. Dashboards du dossier
*Supervision* :

- **Pods (métriques et logs)** : dashboard maison ([dashboards/pods.json](dashboards/pods.json)),
  CPU, mémoire, redémarrages et logs des pods d'un namespace, avec filtre texte ;
- **Node Exporter Full** (grafana.com 1860) : détail des VM ;
- **JVM (Micrometer)** (4701) et **Spring Boot 3.x Statistics** (19004) : services Guichet ;
- **Logs / App** (13639) : logs par `job` (`namespace/app`).

Les dashboards grafana.com sont téléchargés au démarrage du pod Grafana. Pour explorer les logs :
**Explore → Loki**, par exemple `{namespace="guichet", app="reservation"} |= "ERROR"`.

## Requêtes utiles

```promql
# CPU utilisé par nœud (en cœurs)
sum by (instance) (rate(node_cpu_seconds_total{mode!="idle"}[5m]))

# Mémoire des conteneurs Guichet
sum by (pod) (container_memory_working_set_bytes{namespace="guichet", container!=""})

# Requêtes HTTP par service et statut
sum by (app, status) (rate(http_server_requests_seconds_count{namespace="guichet"}[5m]))
```

```logql
# Erreurs des services Guichet sur 5 minutes, par application
sum by (app) (count_over_time({namespace="guichet"} |~ `(?i)error|exception` [5m]))
```

## Métriques des applications Guichet

Les services catalogue, réservation et paiement (Spring Boot) exposent `/actuator/prometheus` via
`micrometer-registry-prometheus`. Leurs pods portent dans `../terraform` les annotations
`prometheus.io/scrape`, `prometheus.io/path` et `prometheus.io/port`, qui les font découvrir par le
job `kubernetes-pods`. Prometheus y ajoute le label `application` (copie de `app`), attendu par les
dashboards JVM et Spring Boot. Le service notification (Python) et le front n'exposent pas encore de
métriques ; leurs logs sont bien dans Loki.

## Données

Volumes hostPath (le cluster n'a pas de provisionneur), en `Retain` : les données survivent à
`terraform destroy`, pas à la perte de la VM.

| Données   | Nœud      | Répertoire                        | Conservation        |
|-----------|-----------|-----------------------------------|---------------------|
| Métriques | `worker2` | `/var/lib/supervision/prometheus` | 7 jours, 4 Go max   |
| Logs      | `master1` | `/var/lib/supervision/loki`       | 7 jours (compacteur) |
| Grafana   | `master1` | `/var/lib/supervision/grafana`    | base SQLite          |
