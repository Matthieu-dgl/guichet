package fr.guichet.reservation.notification;

import java.time.Clock;
import java.util.UUID;

import fr.guichet.reservation.notification.NotificationMessage.Line;
import fr.guichet.reservation.notification.NotificationMessage.ReservationData;
import fr.guichet.reservation.reservation.Reservation;

import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import tools.jackson.databind.json.JsonMapper;

/** Met un e-mail en file d'envoi, dans la transaction en cours (obligatoire). */
@Component
public class NotificationPublisher {

    private final OutboxRepository outbox;
    private final JsonMapper json;
    private final Clock clock;

    NotificationPublisher(OutboxRepository outbox, JsonMapper json, Clock clock) {
        this.outbox = outbox;
        this.json = json;
        this.clock = clock;
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void publish(NotificationType type, Reservation r) {
        UUID id = UUID.randomUUID();
        ReservationData data = new ReservationData(r.getReference(), r.getCustomerFirstName(),
                r.getCustomerLastName(), r.getEventTitle(), r.getEventSlug(), r.getStartsAt(), r.getVenueName(),
                r.getVenueAddress(),
                r.getLines().stream()
                        .map(l -> new Line(l.label(), l.quantity(), l.unitPriceCents(), l.subtotalCents()))
                        .toList(),
                r.getSeats(), r.getTotalCents(), r.getCurrency(), r.getPaidAt() != null, r.isRefunded());
        String payload = json.writeValueAsString(new NotificationMessage(id.toString(), type, r.getCustomerEmail(), data));
        outbox.save(new OutboxMessage(id, type, r.getCustomerEmail(), payload, clock.instant()));
    }
}
