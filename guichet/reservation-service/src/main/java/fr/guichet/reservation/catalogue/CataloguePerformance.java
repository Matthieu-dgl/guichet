package fr.guichet.reservation.catalogue;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** Une séance telle que la décrit le catalogue (GET /api/v1/performances/{id}), réduite à l'utile. */
public record CataloguePerformance(
        UUID id,
        Instant startsAt,
        String status,
        Venue venue,
        List<PriceTier> priceTiers,
        String currency,
        Event event) {

    public record Venue(String name, String address, String postalCode, String city, int capacity) {
    }

    public record PriceTier(String label, int priceCents) {
    }

    public record Event(String slug, String title, String status) {
    }

    public boolean isScheduled() {
        return "SCHEDULED".equals(status);
    }

    public boolean isEventPublished() {
        return "PUBLISHED".equals(event.status());
    }

    public Optional<PriceTier> tier(String label) {
        return priceTiers.stream().filter(t -> t.label().equals(label)).findFirst();
    }
}
