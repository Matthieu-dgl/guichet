-- Une réservation : des places pour une séance du catalogue, au nom d'un client.
-- Les informations de la séance (titre, lieu, date) sont copiées au moment de la réservation :
-- le billet reste lisible même si le catalogue change ou ne répond pas.
create table reservation
(
    id                  uuid primary key,
    reference           varchar(9)   not null unique,
    performance_id      uuid         not null,
    event_slug          varchar(160) not null,
    event_title         varchar(150) not null,
    venue_name          varchar(150) not null,
    venue_address       varchar(255) not null,
    venue_city          varchar(100) not null,
    starts_at           timestamptz  not null,
    customer_first_name varchar(80)  not null,
    customer_last_name  varchar(80)  not null,
    customer_email      varchar(254) not null,
    seats               integer      not null check (seats > 0),
    total_cents         integer      not null check (total_cents >= 0),
    currency            varchar(3)   not null,
    status              varchar(20)  not null,
    created_at          timestamptz  not null,
    cancelled_at        timestamptz
);

create index idx_reservation_performance on reservation (performance_id);
create index idx_reservation_email on reservation (customer_email);

-- Détail par tarif ("Fosse" x 2 à 59 €), prix figé au moment de la réservation
create table reservation_line
(
    reservation_id   uuid        not null references reservation (id) on delete cascade,
    sort_order       integer     not null,
    label            varchar(60) not null,
    unit_price_cents integer     not null check (unit_price_cents >= 0),
    quantity         integer     not null check (quantity > 0),
    primary key (reservation_id, sort_order)
);

-- Places prises par séance. La capacité vient du catalogue (capacité du lieu) :
-- l'incrément est conditionnel ("reserved_seats + n <= capacité"), ce qui empêche la survente
-- même quand plusieurs réservations arrivent en même temps.
create table performance_inventory
(
    performance_id uuid primary key,
    reserved_seats integer     not null check (reserved_seats >= 0),
    updated_at     timestamptz not null
);
