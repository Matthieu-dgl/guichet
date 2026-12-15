package fr.guichet.reservation.reservation;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Représentations JSON exposées par l'API réservation. */
public final class ReservationViews {

    private ReservationViews() {
    }

    public record ReservationResponse(
            String reference,
            ReservationStatus status,
            UUID performanceId,
            String eventSlug,
            String eventTitle,
            String venueName,
            String venueAddress,
            String venueCity,
            Instant startsAt,
            Customer customer,
            List<Line> lines,
            int seats,
            int totalCents,
            String currency,
            Instant createdAt,
            Instant cancelledAt,
            Instant expiresAt,
            Instant paidAt,
            boolean refunded,
            boolean payable,
            boolean cancellable) {

        static ReservationResponse of(Reservation r, Instant now) {
            return new ReservationResponse(r.getReference(), r.getStatus(), r.getPerformanceId(), r.getEventSlug(),
                    r.getEventTitle(), r.getVenueName(), r.getVenueAddress(), r.getVenueCity(), r.getStartsAt(),
                    new Customer(r.getCustomerFirstName(), r.getCustomerLastName(), r.getCustomerEmail()),
                    r.getLines().stream()
                            .map(l -> new Line(l.label(), l.unitPriceCents(), l.quantity(), l.subtotalCents()))
                            .toList(),
                    r.getSeats(), r.getTotalCents(), r.getCurrency(), r.getCreatedAt(), r.getCancelledAt(),
                    r.getExpiresAt(), r.getPaidAt(), r.isRefunded(), r.isPayable(now), r.isCancellable(now));
        }
    }

    public record Customer(String firstName, String lastName, String email) {
    }

    public record Line(String label, int unitPriceCents, int quantity, int subtotalCents) {
    }

    /**
     * De quoi afficher le formulaire de paiement : clientSecret (Stripe) n'est fourni que tant que la
     * réservation est payable. status est celui du paiement (PENDING, PROCESSING, SUCCEEDED...).
     */
    public record PaymentSession(String reference, String status, String clientSecret, int amountCents,
            String currency, Instant expiresAt) {
    }

    /** Places déjà prises pour une séance ; la capacité est celle du lieu, dans le catalogue. */
    public record Availability(UUID performanceId, int reservedSeats) {
    }
}
