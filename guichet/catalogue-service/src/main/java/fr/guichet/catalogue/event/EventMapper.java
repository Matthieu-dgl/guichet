package fr.guichet.catalogue.event;

import java.time.Instant;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.OptionalInt;

import fr.guichet.catalogue.event.CatalogueViews.EventBrief;
import fr.guichet.catalogue.event.CatalogueViews.EventDetails;
import fr.guichet.catalogue.event.CatalogueViews.EventSummary;
import fr.guichet.catalogue.event.CatalogueViews.NextPerformance;
import fr.guichet.catalogue.event.CatalogueViews.PerformanceDetails;
import fr.guichet.catalogue.event.CatalogueViews.PerformanceResponse;
import fr.guichet.catalogue.venue.VenueResponse;

final class EventMapper {

    private EventMapper() {
    }

    /** Résumé calculé sur les séances à venir, restreintes à la ville recherchée s'il y en a une. */
    static EventSummary toSummary(Event event, Instant now, EventSearch search) {
        List<Performance> upcoming = event.upcomingPerformances(now);
        List<Performance> relevant = upcoming.stream()
                .filter(p -> !p.getStartsAt().isBefore(search.fromInstant(now)))
                .filter(p -> search.matchesCity(p.getVenue().getCity()))
                .toList();

        NextPerformance next = relevant.stream().findFirst()
                .map(p -> new NextPerformance(p.getId(), p.getStartsAt(), p.getVenue().getName(),
                        p.getVenue().getCity()))
                .orElse(null);
        List<String> cities = List.copyOf(upcoming.stream()
                .map(p -> p.getVenue().getCity())
                .collect(java.util.stream.Collectors.toCollection(LinkedHashSet::new)));

        return new EventSummary(event.getId(), event.getSlug(), event.getTitle(), event.getSubtitle(),
                event.getCategory(), event.getCategory().label(), event.getImageUrl(), event.isFeatured(),
                next, relevant.size(), cities, minPrice(relevant), CatalogueViews.CURRENCY);
    }

    static EventDetails toDetails(Event event, Instant now) {
        List<PerformanceResponse> performances = event.getPerformances().stream()
                .filter(p -> !p.getStartsAt().isBefore(now))
                .sorted(Comparator.comparing(Performance::getStartsAt))
                .map(EventMapper::toResponse)
                .toList();

        return new EventDetails(event.getId(), event.getSlug(), event.getTitle(), event.getSubtitle(),
                event.getDescription(), event.getCategory(), event.getCategory().label(), event.getStatus(),
                event.getDurationMinutes(), event.getMinAge(), event.getImageUrl(), event.isFeatured(),
                minPrice(event.upcomingPerformances(now)), CatalogueViews.CURRENCY, performances);
    }

    static PerformanceResponse toResponse(Performance performance) {
        OptionalInt min = performance.minPriceCents();
        return new PerformanceResponse(performance.getId(), performance.getStartsAt(), performance.getStatus(),
                VenueResponse.from(performance.getVenue()), List.copyOf(performance.getPriceTiers()),
                min.isPresent() ? min.getAsInt() : null);
    }

    static PerformanceDetails toPerformanceDetails(Performance performance) {
        PerformanceResponse response = toResponse(performance);
        Event event = performance.getEvent();
        EventBrief brief = new EventBrief(event.getId(), event.getSlug(), event.getTitle(), event.getSubtitle(),
                event.getCategory(), event.getCategory().label(), event.getStatus());
        return new PerformanceDetails(response.id(), response.startsAt(), response.status(), response.venue(),
                response.priceTiers(), response.minPriceCents(), CatalogueViews.CURRENCY, brief);
    }

    private static Integer minPrice(List<Performance> performances) {
        OptionalInt min = performances.stream()
                .map(Performance::minPriceCents)
                .filter(OptionalInt::isPresent)
                .mapToInt(OptionalInt::getAsInt)
                .min();
        return min.isPresent() ? min.getAsInt() : null;
    }
}
