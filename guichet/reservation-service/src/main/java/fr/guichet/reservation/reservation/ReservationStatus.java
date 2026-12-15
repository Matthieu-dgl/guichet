package fr.guichet.reservation.reservation;

/**
 * PENDING_PAYMENT : places bloquées en attendant le paiement (jusqu'à expiresAt).
 * CONFIRMED : payée (ou gratuite). CANCELLED : annulée par le client, places rendues (remboursée si payée).
 * EXPIRED : non payée à temps, places rendues.
 */
public enum ReservationStatus {
    PENDING_PAYMENT, CONFIRMED, CANCELLED, EXPIRED
}
