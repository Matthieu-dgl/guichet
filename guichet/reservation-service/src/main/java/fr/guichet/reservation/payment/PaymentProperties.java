package fr.guichet.reservation.payment;

import java.net.URI;
import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** Accès au service paiement (guichet.payment.*). */
@ConfigurationProperties("guichet.payment")
public record PaymentProperties(URI url, Duration connectTimeout, Duration readTimeout) {
}
