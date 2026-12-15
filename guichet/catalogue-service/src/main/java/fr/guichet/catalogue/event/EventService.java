package fr.guichet.catalogue.event;

import java.time.Clock;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

import fr.guichet.catalogue.common.NotFoundException;
import fr.guichet.catalogue.common.PageResponse;
import fr.guichet.catalogue.common.Slugs;
import fr.guichet.catalogue.event.CatalogueViews.CategoryResponse;
import fr.guichet.catalogue.event.CatalogueViews.EventDetails;
import fr.guichet.catalogue.event.CatalogueViews.EventSummary;
import fr.guichet.catalogue.event.CatalogueViews.PerformanceDetails;
import fr.guichet.catalogue.event.CatalogueViews.PerformanceResponse;
import fr.guichet.catalogue.venue.Venue;
import fr.guichet.catalogue.venue.VenueService;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class EventService {

    private final EventRepository events;
    private final PerformanceRepository performances;
    private final VenueService venues;
    private final Clock clock;

    EventService(EventRepository events, PerformanceRepository performances, VenueService venues, Clock clock) {
        this.events = events;
        this.performances = performances;
        this.venues = venues;
        this.clock = clock;
    }

    public PageResponse<EventSummary> search(EventSearch search, int page, int size) {
        Instant now = clock.instant();
        Page<Event> result = events.findAll(EventSpecifications.catalogue(search, now), PageRequest.of(page, size));
        return PageResponse.of(result, event -> EventMapper.toSummary(event, now, search));
    }

    /** Fiche publique : les brouillons restent invisibles. */
    public EventDetails getPublishedBySlug(String slug) {
        Event event = events.findBySlug(slug)
                .filter(e -> e.getStatus() != EventStatus.DRAFT)
                .orElseThrow(() -> new NotFoundException("Événement introuvable : " + slug));
        return EventMapper.toDetails(event, clock.instant());
    }

    /** Une séance, passée ou à venir ; celles des brouillons restent invisibles. */
    public PerformanceDetails getPublicPerformance(UUID id) {
        return performances.findById(id)
                .filter(p -> p.getEvent().getStatus() != EventStatus.DRAFT)
                .map(EventMapper::toPerformanceDetails)
                .orElseThrow(() -> new NotFoundException("Séance introuvable : " + id));
    }

    public List<CategoryResponse> categories() {
        Map<EventCategory, Long> counts = events.countUpcomingByCategory(clock.instant()).stream()
                .collect(Collectors.toMap(EventRepository.CategoryCount::getCategory,
                        EventRepository.CategoryCount::getTotal));
        return Arrays.stream(EventCategory.values())
                .map(c -> new CategoryResponse(c, c.label(), counts.getOrDefault(c, 0L)))
                .toList();
    }

    public List<String> cities() {
        return performances.findUpcomingCities(clock.instant());
    }

    @Transactional
    public EventDetails create(EventRequest request) {
        Event event = new Event(uniqueSlug(request.title()));
        apply(event, request);
        return EventMapper.toDetails(events.save(event), clock.instant());
    }

    /** Le slug ne change pas avec le titre : les liens déjà partagés restent valides. */
    @Transactional
    public EventDetails update(UUID id, EventRequest request) {
        Event event = getEvent(id);
        apply(event, request);
        return EventMapper.toDetails(event, clock.instant());
    }

    @Transactional
    public void delete(UUID id) {
        events.delete(getEvent(id));
    }

    @Transactional
    public PerformanceResponse addPerformance(UUID eventId, PerformanceRequest request) {
        Event event = getEvent(eventId);
        Venue venue = venues.getVenue(request.venueId());
        List<PriceTier> tiers = request.priceTiers().stream()
                .map(t -> new PriceTier(t.label().trim(), t.priceCents()))
                .toList();
        Performance performance = performances.save(new Performance(event, venue, request.startsAt(), tiers));
        event.addPerformance(performance);
        return EventMapper.toResponse(performance);
    }

    @Transactional
    public void removePerformance(UUID eventId, UUID performanceId) {
        Event event = getEvent(eventId);
        Performance performance = event.getPerformances().stream()
                .filter(p -> p.getId().equals(performanceId))
                .findFirst()
                .orElseThrow(() -> new NotFoundException("Séance introuvable : " + performanceId));
        event.removePerformance(performance);
    }

    private Event getEvent(UUID id) {
        return events.findById(id).orElseThrow(() -> new NotFoundException("Événement introuvable : " + id));
    }

    private void apply(Event event, EventRequest r) {
        event.update(r.title().trim(), trimToNull(r.subtitle()), r.description().trim(), r.category(),
                r.statusOrDefault(), r.durationMinutes(), r.minAge(), trimToNull(r.imageUrl()), r.isFeatured());
    }

    private String uniqueSlug(String title) {
        String base = Slugs.of(title);
        String candidate = base;
        for (int i = 2; events.existsBySlug(candidate); i++) {
            candidate = base + "-" + i;
        }
        return candidate;
    }

    private static String trimToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
