# Vigie

Tableau de bord de supervision du cluster Guichet, en une page : état des nœuds, des pods et des
services, trafic HTTP, volume et lignes d'erreur des logs, flux de logs en direct.

- **SvelteKit 3 / Svelte 5 + TypeScript**, `adapter-node`. Graphiques en SVG, sans bibliothèque.
- Les routes serveur `/api/overview` et `/api/logs` interrogent **Prometheus** et **Loki** par leurs
  adresses internes au cluster ; le navigateur n'appelle que Vigie. Une requête en échec n'empêche pas
  l'affichage du reste (bandeau « requêtes en échec »).
- Rafraîchissement toutes les 15 s (logs : 5 s en mode « En direct »), périodes 15 min à 24 h,
  thème clair ou sombre selon le système.
- Sections : synthèse (14 indicateurs), **SLO & SLA**, services, endpoints HTTP, nœuds, capacité par
  namespace, workloads, pods, logs, collecte Prometheus ; barre de navigation avec le nombre de points
  d'attention par section.
- Points d'attention calculés : SLA violé, SLO manqué, budget d'erreur consommé trop vite ou presque
  épuisé, nœud non prêt, CPU/mémoire/disque élevés, disque plein sous 7 jours, mémoire réservée saturée,
  pod non prêt ou en CrashLoopBackOff, OOMKilled, pod proche de sa limite mémoire, workload incomplet,
  service injoignable ou en erreur, heap JVM saturée, attente de connexion BDD, cible Prometheus en
  échec, redémarrages.

## Back-office : pilotage des services

Vue **Services** : une carte par workload du namespace `guichet` (Deployments et StatefulSets) avec
son état, ses réplicas, ses SLO/SLA, ses métriques et ses pods. Actions : **démarrer**, **arrêter**
(les réplicas sont mémorisés dans l'annotation `vigie.guichet/replicas`), **redémarrer** (rollout),
**changer le nombre de réplicas**, **supprimer un pod**. Les actions destructrices demandent une
confirmation ; chacune est inscrite au journal de la vue et dans les logs du pod (donc dans Loki :
`{app="vigie"} |= "action="`). Les événements Kubernetes du namespace sont affichés à côté.

- Droits : compte de service `vigie` et Role `vigie-control` limité aux namespaces de
  `vigie_control_namespaces` (par défaut `guichet`), voir [../vigie.tf](../vigie.tf).
- Vigie n'a pas d'authentification : n'importe qui sur le réseau privé Vagrant peut piloter les services.
- Un `terraform apply` de `../terraform` remet les réplicas déclarés (1) et retire l'annotation de
  redémarrage : les actions de Vigie sont faites pour des essais, pas pour durer.
- En développement, hors cluster : `KUBE_API_URL` (adresse de l'API) et `KUBE_TOKEN`
  (`kubectl -n supervision create token vigie`), plus `NODE_EXTRA_CA_CERTS` vers la CA du cluster.

## SLO et SLA

La route `/api/slo` (cache d'une minute) calcule les SLO sur **7 jours glissants**, la rétention de
Prometheus. Objectifs et engagements se règlent dans [src/lib/slo.ts](src/lib/slo.ts).

| SLO | SLI | Objectif / SLA par défaut |
|-----|-----|---------------------------|
| Disponibilité (par service) | requêtes HTTP sans 5xx, hors Actuator | 99,5 % / 99 % (payment : 99,9 % / 99,5 %) |
| Latence (par service) | requêtes sous le seuil (catalogue 300 ms, reservation 500 ms, payment 1 s) | 99 % / 95 % |
| Joignabilité (par service) | minutes avec au moins un réplica disponible, **arrêts compris** (kube-state-metrics) | 99,5 % / 99 % |
| Nœuds prêts | minutes-nœud à l'état Ready | 99,5 % / 99 % |
| API Kubernetes | requêtes sans 5xx, hors WATCH | 99,9 % / 99,5 % |

Pour chaque SLO : SLI sur 5 min, 1 h, 6 h, 24 h et 7 j, budget d'erreur restant, burn rate,
estimation de l'épuisement du budget, historique horaire et burndown. Alertes multi-fenêtres :
*urgente* au-delà de ×14,4 sur 1 h (confirmée sur 5 min), *à traiter* au-delà de ×6 sur 6 h.

La latence est mesurée requête par requête si les services publient l'histogramme de
`http.server.requests` ; sans histogramme (configuration actuelle), par tranches de 5 min dont la
latence moyenne reste sous le seuil. Pour activer la mesure par requête, ajouter dans
`application.yaml` des services, sans reconstruire Vigie :

```yaml
management:
  metrics:
    distribution:
      slo:
        "[http.server.requests]": 300ms,500ms,1s
```

### Historique (données de test)

Prometheus ne garde que 7 jours. Pour montrer des tendances plus longues, la vue « SLO & SLA » propose un
**historique simulé** (bandeau « Données de test simulées ») par jour (30 j), semaine (12 sem.) ou mois
(6 mois) : valeurs déterministes générées par `src/lib/server/demo.ts`, avec quelques incidents placés,
évaluées contre les vrais SLO et SLA de `src/lib/slo.ts`. API : `GET /api/slo/history?granularity=day|week|month`.

## Développer

Depuis `PROD/supervision/vigie/`, avec Node 24 et pnpm :

```bash
pnpm install
kubectl --kubeconfig ~/.kube/vagrant-prod.yaml -n supervision port-forward svc/loki 3100:3100 &
PROMETHEUS_URL=http://192.168.99.13:30090 LOKI_URL=http://127.0.0.1:3100 pnpm dev
pnpm check   # types (svelte-check)
```

Les variables `PROMETHEUS_URL` et `LOKI_URL` sont déclarées dans [src/env.ts](src/env.ts) ; par défaut,
les adresses internes du namespace `supervision`.

## Publier

```bash
docker buildx build --platform linux/arm64 --push -t ghcr.io/matthieu-dgl/guichet-vigie:0.2.3 .
```

Le paquet GHCR doit être **public** pour que les nœuds puissent le tirer (comme les images Guichet).
Le déploiement est dans [../vigie.tf](../vigie.tf) (NodePort 30300, sur `master1`).
