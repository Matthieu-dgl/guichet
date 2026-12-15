package fr.guichet.reservation.notification;

import java.time.Instant;
import java.util.List;

/** Corps envoyé à POST /api/v1/notifications : le type d'e-mail, le destinataire et la réservation. */
public record NotificationMessage(String id, NotificationType type, String to, ReservationData reservation) {

    public record ReservationData(
            String reference,
            String firstName,
            String lastName,
            String eventTitle,
            String eventSlug,
            Instant startsAt,
            String venueName,
            String venueAddress,
            List<Line> lines,
            int seats,
            int totalCents,
            String currency,
            boolean paid,
            boolean refunded) {
    }

    public record Line(String label, int quantity, int unitPriceCents, int subtotalCents) {
    }
}
