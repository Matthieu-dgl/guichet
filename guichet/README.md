# Guichet

Billetterie de concerts, théâtre et spectacles, découpée en services.
Ce dossier contient cinq briques :

| Dossier              | Rôle                                                                 | Stack                                              |
|----------------------|----------------------------------------------------------------------|----------------------------------------------------|
| `catalogue-service/` | **Catalogue** : événements, lieux, séances, grilles tarifaires       | Spring Boot 4.2, Java 25, PostgreSQL 18, Flyway    |
| `reservation-service/` | **Réservation** : places prises par séance, réservations, annulations, outbox des e-mails | Spring Boot 4.2, Java 25, PostgreSQL 18, Flyway  |
| `payment-service/`   | **Paiement** : PaymentIntents Stripe, annulations, remboursements    | Spring Boot 4.2, Java 25, stripe-java, PostgreSQL 18 |
| `notification-service/` | **Notifications** : e-mails de confirmation (avec le **billet en QR code**), d'annulation, d'expiration | Python 3.14, FastAPI, Jinja2, segno, smtplib (Mailpit en test) |
| `front/`             | Site public : programmation, fiches événement, réservation, paiement | Next.js 16, React 19, Tailwind 4, Motion, Stripe Elements |

```
navigateur ──► front (Next.js, :3000) ──┬──► catalogue-service (:8080) ──► PostgreSQL catalogue
    │                                    │            ▲ tarifs, date, capacité du lieu
    │                                    └──► reservation-service (:8081) ──► PostgreSQL réservation
    │                                                 │      │
    │                         paiement, remboursement │      │ outbox (relais toutes les 10 s)
    │                                                 ▼      ▼
    │                     payment-service (:8082)   notification-service (:8083)
    │                       │  PostgreSQL paiement        │ SMTP
    │                       ▼                             ▼
    └── Stripe.js ────► API Stripe (mode test)        Mailpit (:1025, interface :8025)

  rendu serveur et Server Actions : seules les données de carte vont du navigateur à Stripe
```

### Parcours d'une réservation payante

1. Le client choisit ses places : la réservation passe en `PENDING_PAYMENT` et **bloque les places
   15 minutes** (`RESERVATION_PAYMENT_HOLD`). Le service réservation demande un PaymentIntent au
   service paiement, qui seul connaît la clé secrète Stripe.
2. Le front affiche le Payment Element de Stripe (carte, Link…) avec le `clientSecret`. Les
   coordonnées bancaires ne passent jamais par Guichet.
3. Après paiement, Stripe renvoie vers `/reservations/{ref}/paiement/retour` : le front demande au
   service réservation de vérifier le paiement auprès de Stripe, puis la réservation passe en
   `CONFIRMED` et l'e-mail de confirmation part.
4. Pas de webhook (le cluster n'est pas joignable par Stripe) : toutes les 30 s, un balayage vérifie
   les réservations en attente. Payée → confirmée ; délai dépassé → PaymentIntent annulé, places
   libérées, réservation `EXPIRED` et e-mail « expirée ».
5. Annuler une réservation payée la rembourse intégralement (remboursement Stripe idempotent).

Une réservation gratuite (total à 0 €) est confirmée tout de suite, sans passer par Stripe.

Les e-mails passent par une **outbox** en base réservation, écrite dans la même transaction que le
changement d'état : rien n'est perdu si le service notification ou le SMTP est en panne. Les
messages en échec sont retentés avec un délai croissant (10 s, 20 s, 40 s… jusqu'à 1 h).

## Lancer en local

Prérequis : Java 25, Node 24 + pnpm, Python 3.14+, Docker.

Les clés Stripe de **test** se mettent dans des fichiers `.env.local`, ignorés par git et par Docker :

```bash
echo 'STRIPE_SECRET_KEY=sk_test_…' > payment-service/.env.local       # clé secrète, côté serveur
echo 'STRIPE_PUBLISHABLE_KEY=pk_test_…' > front/.env.local            # clé publiable
```

```bash
# 1. Service catalogue (démarre PostgreSQL via compose.yaml, charge les données de démo)
cd catalogue-service
./mvnw spring-boot:run
# API : http://localhost:8080/api/v1/events — Swagger : http://localhost:8080/swagger-ui.html

# 2. Service réservation (sa propre base PostgreSQL via compose.yaml ; lit le catalogue sur :8080)
cd reservation-service
./mvnw spring-boot:run
# API : http://localhost:8081/api/v1/reservations — Swagger : http://localhost:8081/swagger-ui.html

# 3. Service paiement (sa base via compose.yaml ; lit STRIPE_SECRET_KEY dans .env.local)
cd payment-service
./mvnw spring-boot:run
# API : http://localhost:8082/api/v1/payments — Swagger : http://localhost:8082/swagger-ui.html

# 4. Mailpit + service notification
cd notification-service
docker compose up -d                      # Mailpit : SMTP :1025, boîte de réception http://localhost:8025
python3 -m venv .venv && .venv/bin/pip install -e '.[test]'
.venv/bin/uvicorn app.main:app --port 8083

# 5. Front
cd front
pnpm install
pnpm dev
# http://localhost:3000
```

Si des ports sont déjà pris, par exemple :

```bash
(cd catalogue-service && SERVER_PORT=8090 ./mvnw spring-boot:run)
(cd payment-service && SERVER_PORT=8092 ./mvnw spring-boot:run)
(cd notification-service && MAILPIT_SMTP_PORT=1026 MAILPIT_UI_PORT=8026 docker compose up -d \
  && SMTP_PORT=1026 FRONT_BASE_URL=http://localhost:3001 .venv/bin/uvicorn app.main:app --port 8093)
(cd reservation-service && SERVER_PORT=8091 CATALOGUE_API_URL=http://localhost:8090 \
  PAYMENT_API_URL=http://localhost:8092 NOTIFICATION_API_URL=http://localhost:8093 ./mvnw spring-boot:run)
(cd front && CATALOGUE_API_URL=http://localhost:8090 RESERVATION_API_URL=http://localhost:8091 pnpm dev --port 3001)
```

Pour tester l'expiration sans attendre 15 minutes : `RESERVATION_PAYMENT_HOLD=PT2M` sur le
service réservation.

### Cartes de test Stripe

| Carte                 | Résultat                                   |
|-----------------------|--------------------------------------------|
| `4242 4242 4242 4242` | Paiement accepté                           |
| `4000 0025 0000 3155` | Authentification 3-D Secure demandée       |
| `4000 0000 0000 9995` | Refusée (fonds insuffisants)               |

Date d'expiration future, CVC quelconque. Les paiements apparaissent dans le tableau de bord
Stripe, en mode test.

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
| POST    | `/reservations/{reference}/cancellation`    | Annule (corps `{"email": ...}`) avant le début de la séance, rend les places et rembourse si payée |
| GET     | `/reservations/{reference}/payment?email=`  | Session de paiement : `clientSecret` Stripe tant que la réservation est payable |
| POST    | `/reservations/{reference}/payment-confirmation` | Vérifie le paiement auprès du service paiement (corps `{"email": ...}`) et confirme |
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
- Statuts : `PENDING_PAYMENT` (places bloquées, `expiresAt`), `CONFIRMED`, `CANCELLED`
  (`refunded` si remboursée), `EXPIRED`.
- Si le service paiement ne répond pas à la création, la réservation est aussitôt libérée (503) :
  aucune place ne reste bloquée sans moyen de payer.
- Erreurs Problem Details : 400 (champs invalides avec `errors`, tarif inconnu, trop de places),
  404 (séance ou réservation inconnue), 409 (complet, séance annulée ou commencée, déjà annulée),
  503 (catalogue ou paiement injoignable).

```bash
cd reservation-service && ./mvnw test   # Testcontainers ; catalogue, paiement et notifications simulés
```

## API paiement (`/api/v1`, interne)

| Méthode | Chemin                              | Description                                                         |
|---------|-------------------------------------|---------------------------------------------------------------------|
| POST    | `/payments`                         | Crée (ou retrouve) le paiement d'une réservation : `reservationReference`, `amountCents`, `currency`, `email`, `description`. 201 |
| GET     | `/payments/{reference}`             | État synchronisé avec Stripe ; `clientSecret` tant qu'il est en attente |
| POST    | `/payments/{reference}/cancellation` | Annule le PaymentIntent (reste `SUCCEEDED` s'il a été payé entre-temps) |
| POST    | `/payments/{reference}/refund`      | Rembourse intégralement un paiement réussi (409 sinon)              |

- Un paiement par réservation. Les appels Stripe portent une clé d'idempotence par réservation :
  rejouer une création ou un remboursement ne débite ni ne rembourse deux fois.
- Clé absente ou Stripe injoignable : 503.

```bash
cd payment-service && ./mvnw test        # Stripe simulé
# Contre l'API Stripe de test (clé dans .env.local) :
set -a && . ./.env.local && set +a && ./mvnw test -Dtest=StripeGatewayIT
```

## API notification (`/api/v1`, interne)

| Méthode | Chemin            | Description                                                           |
|---------|-------------------|-----------------------------------------------------------------------|
| POST    | `/notifications`  | Envoie un e-mail : `id`, `type` (`RESERVATION_CONFIRMED`, `RESERVATION_CANCELLED`, `RESERVATION_EXPIRED`), `to`, `reservation`. 202 |
| GET     | `/health/liveness`, `/health/readiness` | Sondes (la seconde vérifie la connexion SMTP)   |

E-mails HTML + texte (gabarits Jinja2 dans `app/templates/`), dates en heure de Paris, en-tête
`X-Guichet-Notification-Id`. Variables : `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`,
`SMTP_PASSWORD`, `SMTP_STARTTLS`, `MAIL_FROM`, `FRONT_BASE_URL`.

```bash
cd notification-service && .venv/bin/pytest   # serveur SMTP de test intégré (aiosmtpd)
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
- Paiement : `/reservations/{référence}/paiement` (Payment Element Stripe, compte à rebours des
  places bloquées) et `/reservations/{référence}/paiement/retour` (retour de Stripe).
- Les formulaires passent par des Server Actions. Les réservations faites depuis un navigateur sont
  mémorisées dans un cookie httpOnly (`guichet_reservations` : référence + e-mail, 20 au plus).

Variables d'environnement (lues côté serveur à chaque requête) : `CATALOGUE_API_URL`,
`RESERVATION_API_URL` et `STRIPE_PUBLISHABLE_KEY` (sans elle, la page de paiement indique que le
paiement n'est pas configuré).

## Images Docker

```bash
docker build -t guichet/catalogue-service:0.2.0 catalogue-service
docker build -t guichet/reservation-service:0.2.0 reservation-service
docker build -t guichet/payment-service:0.1.0 payment-service
docker build -t guichet/notification-service:0.1.0 notification-service
docker build -t guichet/front:0.3.0 front
```

Les images sont construites pour l'architecture de la machine (arm64 sur un Mac Apple Silicon,
comme les VM du cluster). Aucune clé Stripe n'est intégrée aux images : les `.env*` sont exclus
du contexte de build.

Configuration à l'exécution :

| Image             | Variables                                                                 |
|-------------------|---------------------------------------------------------------------------|
| catalogue-service | `SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME`, `SPRING_DATASOURCE_PASSWORD` |
| reservation-service | Mêmes variables `SPRING_DATASOURCE_*` (sa propre base), `CATALOGUE_API_URL`, `PAYMENT_API_URL`, `NOTIFICATION_API_URL`, `RESERVATION_PAYMENT_HOLD` ; écoute sur 8081 |
| payment-service   | `SPRING_DATASOURCE_*` (sa propre base), `STRIPE_SECRET_KEY` ; écoute sur 8082 |
| notification-service | `SMTP_HOST`, `SMTP_PORT`, `MAIL_FROM`, `FRONT_BASE_URL` ; écoute sur 8083 |
| front             | `CATALOGUE_API_URL`, `RESERVATION_API_URL`, `STRIPE_PUBLISHABLE_KEY`      |

## Déploiement Kubernetes

Le cluster du dossier `PROD/` peut recevoir les trois bases PostgreSQL, les services catalogue,
réservation, paiement et notification, Mailpit et le front via Terraform. Voir [../terraform/README.md](../terraform/README.md) pour publier les images arm64,
configurer les variables, déployer et accéder au front.
