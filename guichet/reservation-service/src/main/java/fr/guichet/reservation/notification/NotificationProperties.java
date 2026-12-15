package fr.guichet.reservation.notification;

import java.net.URI;
import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** Accès au service notification (guichet.notification.*). */
@ConfigurationProperties("guichet.notification")
public record NotificationProperties(URI url, Duration connectTimeout, Duration readTimeout) {
}
