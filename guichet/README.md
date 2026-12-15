# Guichet

Billetterie de concerts, théâtre et spectacles, découpée en services.
Ce dossier contient les deux premières briques :

| Dossier              | Rôle                                                                 | Stack                                              |
|----------------------|----------------------------------------------------------------------|----------------------------------------------------|
| `catalogue-service/` | **Catalogue** : événements, lieux, séances, grilles tarifaires       | Spring Boot 4.2, Java 25, PostgreSQL 18, Flyway    |
| `front/`             | Site public : programmation, filtres, fiches événement               | Next.js 16, React 19, Tailwind 4, Motion           |

Le catalogue ne gère ni les places disponibles, ni les réservations, ni les paiements :
ce seront d'autres services.

```
navigateur ──► front (Next.js, :3000) ──► catalogue-service (:8080) ──► PostgreSQL
                  rendu serveur, l'API n'est pas exposée au navigateur
```

## Lancer en local

Prérequis : Java 25, Node 24 + pnpm, Docker.

```bash
# 1. Service catalogue (démarre PostgreSQL via compose.yaml, charge les données de démo)
cd catalogue-service
./mvnw spring-boot:run
# API : http://localhost:8080/api/v1/events — Swagger : http://localhost:8080/swagger-ui.html

# 2. Front
cd front
pnpm install
pnpm dev
# http://localhost:3000
```

Si le port 8080 est déjà pris :
`./mvnw spring-boot:run -Dspring-boot.run.arguments=--server.port=8081`
puis `CATALOGUE_API_URL=http://localhost:8081 pnpm dev --port 3001`.

## API du catalogue (`/api/v1`)

| Méthode | Chemin                                   | Description                                                              |
|---------|------------------------------------------|--------------------------------------------------------------------------|
| GET     | `/events`                                | Catalogue public, trié par prochaine date. Filtres : `category`, `city`, `q`, `from`, `to` (AAAA-MM-JJ), `featured`, `page`, `size` (≤ 50) |
| GET     | `/events/{slug}`                         | Fiche d'un événement et ses séances à venir                              |
| POST    | `/events`                                | Crée un événement (brouillon par défaut)                                 |
| PUT     | `/events/{id}`                           | Modifie un événement (le slug ne change pas)                             |
| DELETE  | `/events/{id}`                           | Supprime un événement et ses séances                                     |
| POST    | `/events/{id}/performances`              | Ajoute une séance : lieu, date, grille tarifaire                         |
| DELETE  | `/events/{id}/performances/{perfId}`     | Supprime une séance                                                      |
| GET/POST/PUT/DELETE | `/venues`, `/venues/{id}`    | Lieux (suppression refusée s'ils accueillent des séances : 409)         |
| GET     | `/categories`                            | Catégories et nombre d'événements à venir                                |
| GET     | `/cities`                                | Villes ayant des séances à venir                                         |

- Prix en centimes (`priceCents`), dates en UTC (ISO 8601).
- Erreurs au format Problem Details (`application/problem+json`), avec `errors` par champ en cas de validation.
- La recherche ignore la casse et les accents (« theatre » trouve « Théâtre »).
- Sondes Kubernetes : `/actuator/health/liveness` et `/actuator/health/readiness`.

### Données de démonstration

`src/main/resources/db/demo` charge 9 lieux et 14 événements fictifs (dont un brouillon et un
événement passé), **uniquement si le catalogue est vide**. Les dates sont relatives au jour du
chargement. Pour s'en passer : `CATALOGUE_FLYWAY_LOCATIONS=classpath:db/migration`.

### Tests

```bash
cd catalogue-service && ./mvnw test   # Testcontainers : Docker doit tourner
```

## Front

- Thème glassmorphism sombre : verre dépoli (`glass`, `glass-strong` dans `globals.css`) sur un fond
  « aurore » animé.
- Animations [Motion](https://motion.dev) : pile 3D des événements à la une qui suit la souris, cartes
  inclinables avec reflet, titre révélé mot par mot, filtres à pastille animée, grille qui se réorganise.
  Tout est coupé si le système demande moins d'animations (`prefers-reduced-motion`).
- Affiches générées à partir de la catégorie et du slug : aucune image externe.
- Polices auto-hébergées (`src/app/fonts`) : le build ne dépend pas de Google Fonts.
- Next.js Cache Components : la page est servie avec une coquille statique, les données arrivent
  en streaming. Le build n'a pas besoin de l'API.

Variable d'environnement : `CATALOGUE_API_URL` (lue côté serveur à chaque requête).

## Images Docker

```bash
docker build -t guichet/catalogue-service:0.1.0 catalogue-service
docker build -t guichet/front:0.1.0 front
```

Les images sont construites pour l'architecture de la machine (arm64 sur un Mac Apple Silicon,
comme les VM du cluster).

Configuration à l'exécution :

| Image             | Variables                                                                 |
|-------------------|---------------------------------------------------------------------------|
| catalogue-service | `SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME`, `SPRING_DATASOURCE_PASSWORD` |
| front             | `CATALOGUE_API_URL`                                                       |

## Déploiement Kubernetes

Le cluster du dossier `PROD/` peut recevoir PostgreSQL, le service catalogue et le front via
Terraform. Voir [../terraform/README.md](../terraform/README.md) pour publier les images arm64,
configurer les variables, déployer et accéder au front.
