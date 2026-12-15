-- Un paiement par réservation, porté par un PaymentIntent Stripe.
-- Le secret client (client_secret) n'est pas stocké : il est relu chez Stripe à la demande.
create table payment
(
    id                    uuid primary key,
    reservation_reference varchar(9)   not null unique,
    amount_cents          integer      not null check (amount_cents > 0),
    currency              varchar(3)   not null,
    customer_email        varchar(254) not null,
    description           varchar(255) not null,
    provider_payment_id   varchar(255) not null unique,
    status                varchar(20)  not null,
    created_at            timestamptz  not null,
    updated_at            timestamptz  not null,
    refunded_at           timestamptz
);
