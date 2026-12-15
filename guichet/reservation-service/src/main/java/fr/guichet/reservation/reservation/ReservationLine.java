package fr.guichet.reservation.reservation;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;

/** Des places d'un même tarif ("Fosse" x 2 à 5900 centimes), au prix du jour de la réservation. */
@Embeddable
public record ReservationLine(
        @Column(name = "label", nullable = false, length = 60) String label,
        @Column(name = "unit_price_cents", nullable = false) int unitPriceCents,
        @Column(name = "quantity", nullable = false) int quantity) {

    public int subtotalCents() {
        return unitPriceCents * quantity;
    }
}
