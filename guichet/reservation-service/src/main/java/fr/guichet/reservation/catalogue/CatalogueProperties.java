package fr.guichet.reservation.catalogue;

import java.net.URI;
import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** Accès au service catalogue (guichet.catalogue.*). */
@ConfigurationProperties("guichet.catalogue")
public record CatalogueProperties(URI url, Duration connectTimeout, Duration readTimeout) {
}
