package fr.guichet.reservation.notification;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * Un e-mail à envoyer, enregistré dans la même transaction que le changement de la réservation :
 * il part même si le service notification est indisponible à ce moment-là.
 */
@Entity
@Table(name = "notification_outbox")
public class OutboxMessage {

    private static final Duration MAX_DELAY = Duration.ofHours(1);

    @Id
    private UUID id;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 40)
    private NotificationType type;

    @Column(nullable = false, length = 254)
    private String recipient;

    @Column(nullable = false, columnDefinition = "text")
    private String payload;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(nullable = false)
    private int attempts;

    @Column(name = "next_attempt_at", nullable = false)
    private Instant nextAttemptAt;

    @Column(name = "sent_at")
    private Instant sentAt;

    @Column(name = "last_error", length = 500)
    private String lastError;

    protected OutboxMessage() {
    }

    OutboxMessage(UUID id, NotificationType type, String recipient, String payload, Instant now) {
        this.id = id;
        this.type = type;
        this.recipient = recipient;
        this.payload = payload;
        this.createdAt = now;
        this.nextAttemptAt = now;
    }

    void markSent(Instant now) {
        attempts++;
        sentAt = now;
        lastError = null;
    }

    /** Nouvel essai de plus en plus tard : 10 s, 20 s, 40 s... jusqu'à une heure. */
    void markFailed(Instant now, String error) {
        attempts++;
        long seconds = Math.min(MAX_DELAY.toSeconds(), 10L << Math.min(attempts - 1, 20));
        nextAttemptAt = now.plusSeconds(seconds);
        lastError = error == null ? null : error.substring(0, Math.min(500, error.length()));
    }

    public UUID getId() {
        return id;
    }

    public NotificationType getType() {
        return type;
    }

    public String getRecipient() {
        return recipient;
    }

    public String getPayload() {
        return payload;
    }

    public int getAttempts() {
        return attempts;
    }

    public Instant getSentAt() {
        return sentAt;
    }

    public String getLastError() {
        return lastError;
    }
}
