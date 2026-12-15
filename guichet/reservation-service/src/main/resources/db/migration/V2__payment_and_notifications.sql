-- Paiement : une réservation payante attend son paiement jusqu'à expires_at (places bloquées).
-- Les réservations existantes, confirmées sans paiement, restent confirmées.
alter table reservation
    add column expires_at timestamptz,
    add column paid_at    timestamptz,
    add column refunded   boolean not null default false;

create index idx_reservation_pending on reservation (expires_at) where status = 'PENDING_PAYMENT';

-- E-mails à envoyer au service notification ("outbox") : écrits dans la transaction de la réservation
create table notification_outbox
(
    id              uuid primary key,
    type            varchar(40)  not null,
    recipient       varchar(254) not null,
    payload         text         not null,
    created_at      timestamptz  not null,
    attempts        integer      not null default 0,
    next_attempt_at timestamptz  not null,
    sent_at         timestamptz,
    last_error      varchar(500)
);

create index idx_outbox_due on notification_outbox (next_attempt_at) where sent_at is null;
