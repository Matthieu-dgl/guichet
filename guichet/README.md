# Guichet

Billetterie de concerts, théâtre et spectacles, découpée en services.
Ce dossier contient trois briques :

| Dossier              | Rôle                                                                 | Stack                                              |
|----------------------|----------------------------------------------------------------------|----------------------------------------------------|
| `catalogue-service/` | **Catalogue** : événements, lieux, séances, grilles tarifaires       | Spring Boot 4.2, Java 25, PostgreSQL 18, Flyway    |
| `reservation-service/` | **Réservation** : places prises par séance, réservations, annulations | Spring Boot 4.2, Java 25, PostgreSQL 18, Flyway  |
| `front/`             | Site public : programmation, fiches événement, réservation           | Next.js 16, React 19, Tailwind 4, Motion           |

Le paiement n'est pas géré : une réservation bloque les places sans paiement en ligne.

```
navigateur ──► front (Next.js, :3000) ──┬──► catalogue-service (:8080) ──► PostgreSQL catalogue
                                         │            ▲
                                         │            │ tarifs, date, capacité du lieu
                                         └──► reservation-service (:8081) ──► PostgreSQL réservation
            rendu serveur et Server Actions : aucune API n'est exposée au navigateur
```

## Lancer en local

Prérequis : Java 25, Node 24 + pnpm, Docker.

```bash
# 1. Service catalogue (démarre PostgreSQL via compose.yaml, charge les données de démo)
cd catalogue-service
./mvnw spring-boot:run
# API : http://localhost:8080/api/v1/events — Swagger : http://localhost:8080/swagger-ui.html

# 2. Service réservation (sa propre base PostgreSQL via compose.yaml ; lit le catalogue sur :8080)
cd reservation-service
./mvnw spring-boot:run
# API : http://localhost:8081/api/v1/reservations — Swagger : http://localhost:8081/swagger-ui.html

# 3. Front
cd front
pnpm install
pnpm dev
# http://localhost:3000
```

Si les ports 8080/8081 sont déjà pris, par exemple :

```bash
(cd catalogue-service && ./mvnw spring-boot:run -Dspring-boot.run.arguments=--server.port=8090)
(cd reservation-service && CATALOGUE_API_URL=http://localhost:8090 \
  ./mvnw spring-boot:run -Dspring-boot.run.arguments=--server.port=8091)
(cd front && CATALOGUE_API_URL=http://localhost:8090 RESERVATION_API_URL=http://localhost:8091 pnpm dev --port 3001)
```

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
| GET     | `/performances/{id}`                     | Une séance et son événement (tarifs, lieu et capacité, statut), même passée ; 404 pour un brouillon |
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

## API réservation (`/api/v1`)

| Méthode | Chemin                                      | Description                                                            |
|---------|---------------------------------------------|------------------------------------------------------------------------|
| POST    | `/reservations`                             | Réserve des places : `performanceId`, `customer` (`firstName`, `lastName`, `email`), `items` (`tier`, `quantity`). 201 + `Location` |
| GET     | `/reservations/{reference}?email=`          | Une réservation, avec sa référence **et** l'e-mail du client (sinon 404) |
| POST    | `/reservations/{reference}/cancellation`    | Annule (corps `{"email": ...}`) avant le début de la séance et rend les places |
| GET     | `/availability?performanceIds=a,b`          | Places déjà réservées par séance (≤ 50 séances)                         |

- Le catalogue fait foi : à chaque réservation, le service relit la séance (`GET /performances/{id}`)
  pour le prix de chaque tarif, la date, le statut et la capacité du lieu. Rien n'est cru du client.
- Pas de survente : les places sont prises par une mise à jour conditionnelle
  (`reserved_seats + n <= capacité`) que PostgreSQL sérialise, même avec plusieurs instances.
- 10 places au plus par réservation (`guichet.reservation.max-seats`).
- Références lisibles et difficiles à deviner (`K7QM-3XPA`, 2^40 combinaisons). Sans compte client,
  référence + e-mail suffisent pour consulter ou annuler.
- Les infos de la séance (titre, lieu, date) sont copiées dans la réservation : le billet reste
  lisible si le catalogue change ou ne répond pas.
- Erreurs Problem Details : 400 (champs invalides avec `errors`, tarif inconnu, trop de places),
  404 (séance ou réservation inconnue), 409 (complet, séance annulée ou commencée, déjà annulée),
  503 (catalogue injoignable).

```bash
cd reservation-service && ./mvnw test   # Testcontainers ; le catalogue est simulé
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
- Réservation : bouton « Réserver » sur chaque séance (avec « Plus que N places » quand il en reste
  peu), page `/reserver/{séance}` (choix des places par tarif, coordonnées, total), billet
  `/reservations/{référence}` avec annulation en deux temps, et `/reservations` (« Mes
  réservations ») avec un formulaire pour retrouver une réservation par référence + e-mail.
- Les formulaires passent par des Server Actions. Les réservations faites depuis un navigateur sont
  mémorisées dans un cookie httpOnly (`guichet_reservations` : référence + e-mail, 20 au plus).

Variables d'environnement (lues côté serveur à chaque requête) : `CATALOGUE_API_URL` et
`RESERVATION_API_URL`.

## Images Docker

```bash
docker build -t guichet/catalogue-service:0.2.0 catalogue-service
docker build -t guichet/reservation-service:0.1.0 reservation-service
docker build -t guichet/front:0.2.0 front
```

Les images sont construites pour l'architecture de la machine (arm64 sur un Mac Apple Silicon,
comme les VM du cluster).

Configuration à l'exécution :

| Image             | Variables                                                                 |
|-------------------|---------------------------------------------------------------------------|
| catalogue-service | `SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME`, `SPRING_DATASOURCE_PASSWORD` |
| reservation-service | Mêmes variables `SPRING_DATASOURCE_*` (sa propre base), `CATALOGUE_API_URL` ; écoute sur 8081 |
| front             | `CATALOGUE_API_URL`, `RESERVATION_API_URL`                                |

## Déploiement Kubernetes

Le cluster du dossier `PROD/` peut recevoir les deux bases PostgreSQL, les services catalogue et
réservation et le front via Terraform. Voir [../terraform/README.md](../terraform/README.md) pour publier les images arm64,
configurer les variables, déployer et accéder au front.
