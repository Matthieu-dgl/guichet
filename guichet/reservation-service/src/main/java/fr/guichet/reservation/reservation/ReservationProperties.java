package fr.guichet.reservation.reservation;

import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** Règles de réservation (guichet.reservation.*). */
@ConfigurationProperties("guichet.reservation")
public record ReservationProperties(int maxSeats, Duration paymentHold) {
}
