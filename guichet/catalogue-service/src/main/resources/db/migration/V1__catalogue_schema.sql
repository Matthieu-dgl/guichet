-- Recherche insensible aux accents ("theatre" trouve "Théâtre")
create extension if not exists unaccent;

create table venue
(
    id          uuid primary key,
    name        varchar(150) not null unique,
    address     varchar(255) not null,
    postal_code varchar(10)  not null,
    city        varchar(100) not null,
    capacity    integer      not null check (capacity > 0),
    created_at  timestamptz  not null,
    updated_at  timestamptz  not null
);

create table event
(
    id               uuid primary key,
    slug             varchar(160) not null unique,
    title            varchar(150) not null,
    subtitle         varchar(200),
    description      text         not null,
    category         varchar(20)  not null,
    status           varchar(20)  not null,
    duration_minutes integer check (duration_minutes > 0),
    min_age          integer check (min_age >= 0),
    image_url        varchar(500),
    featured         boolean      not null default false,
    created_at       timestamptz  not null,
    updated_at       timestamptz  not null
);

create index idx_event_category on event (category);
create index idx_event_status on event (status);

-- Une séance : un événement, dans un lieu, à une date
create table performance
(
    id         uuid primary key,
    event_id   uuid        not null references event (id) on delete cascade,
    venue_id   uuid        not null references venue (id),
    starts_at  timestamptz not null,
    status     varchar(20) not null,
    created_at timestamptz not null,
    updated_at timestamptz not null
);

create index idx_performance_event on performance (event_id);
create index idx_performance_venue on performance (venue_id);
create index idx_performance_starts_at on performance (starts_at);

-- Grille tarifaire d'une séance (Fosse, Catégorie 1, ...), en centimes
create table price_tier
(
    performance_id uuid        not null references performance (id) on delete cascade,
    sort_order     integer     not null,
    label          varchar(60) not null,
    price_cents    integer     not null check (price_cents >= 0),
    primary key (performance_id, sort_order)
);
