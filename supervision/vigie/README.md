# Vigie

Tableau de bord de supervision du cluster Guichet, en une page : état des nœuds, des pods et des
services, trafic HTTP, volume et lignes d'erreur des logs, flux de logs en direct.

- **SvelteKit 3 / Svelte 5 + TypeScript**, `adapter-node`. Graphiques en SVG, sans bibliothèque.
- Les routes serveur `/api/overview` et `/api/logs` interrogent **Prometheus** et **Loki** par leurs
  adresses internes au cluster ; le navigateur n'appelle que Vigie. Une requête en échec n'empêche pas
  l'affichage du reste (bandeau « requêtes en échec »).
- Rafraîchissement toutes les 15 s (logs : 5 s en mode « En direct »), périodes 15 min à 24 h,
  thème clair ou sombre selon le système.
- Points d'attention calculés : nœud non prêt, CPU/mémoire/disque élevés, pod non prêt, service
  injoignable ou en erreur, cible Prometheus en échec, redémarrages.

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
docker buildx build --platform linux/arm64 --push -t ghcr.io/matthieu-dgl/guichet-vigie:0.1.0 .
```

Le paquet GHCR doit être **public** pour que les nœuds puissent le tirer (comme les images Guichet).
Le déploiement est dans [../vigie.tf](../vigie.tf) (NodePort 30300, sur `master1`).
