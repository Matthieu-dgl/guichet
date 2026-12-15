package fr.guichet.catalogue.event;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import fr.guichet.catalogue.venue.VenueResponse;

/** Représentations JSON exposées par l'API catalogue. */
public final class CatalogueViews {

    public static final String CURRENCY = "EUR";

    private CatalogueViews() {
    }

    /** Carte d'événement dans une liste. */
    public record EventSummary(
            UUID id,
            String slug,
            String title,
            String subtitle,
            EventCategory category,
            String categoryLabel,
            String imageUrl,
            boolean featured,
            NextPerformance nextPerformance,
            int upcomingPerformances,
            List<String> cities,
            Integer minPriceCents,
            String currency) {
    }

    public record NextPerformance(UUID id, Instant startsAt, String venueName, String city) {
    }

    /** Fiche complète d'un événement, avec ses séances à venir. */
    public record EventDetails(
            UUID id,
            String slug,
            String title,
            String subtitle,
            String description,
            EventCategory category,
            String categoryLabel,
            EventStatus status,
            Integer durationMinutes,
            Integer minAge,
            String imageUrl,
            boolean featured,
            Integer minPriceCents,
            String currency,
            List<PerformanceResponse> performances) {
    }

    public record PerformanceResponse(
            UUID id,
            Instant startsAt,
            PerformanceStatus status,
            VenueResponse venue,
            List<PriceTier> priceTiers,
            Integer minPriceCents) {
    }

    /**
     * Une séance seule, avec l'événement auquel elle appartient : lue par le service réservation
     * (tarifs, capacité, statut) et par la page de réservation du front.
     */
    public record PerformanceDetails(
            UUID id,
            Instant startsAt,
            PerformanceStatus status,
            VenueResponse venue,
            List<PriceTier> priceTiers,
            Integer minPriceCents,
            String currency,
            EventBrief event) {
    }

    public record EventBrief(
            UUID id,
            String slug,
            String title,
            String subtitle,
            EventCategory category,
            String categoryLabel,
            EventStatus status) {
    }

    public record CategoryResponse(EventCategory code, String label, long upcomingEvents) {
    }
}
