package fr.guichet.catalogue.event;

import java.net.URI;
import java.time.LocalDate;
import java.util.UUID;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;

import fr.guichet.catalogue.common.PageResponse;
import fr.guichet.catalogue.event.CatalogueViews.EventDetails;
import fr.guichet.catalogue.event.CatalogueViews.EventSummary;
import fr.guichet.catalogue.event.CatalogueViews.PerformanceResponse;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Événements")
@RestController
@RequestMapping("/api/v1/events")
class EventController {

    private final EventService service;

    EventController(EventService service) {
        this.service = service;
    }

    @Operation(summary = "Catalogue public : événements publiés ayant une séance à venir, par date")
    @GetMapping
    PageResponse<EventSummary> search(
            @RequestParam(required = false) EventCategory category,
            @RequestParam(required = false) @Size(max = 100) String city,
            @RequestParam(required = false) @Size(max = 100) String q,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(required = false) Boolean featured,
            @RequestParam(defaultValue = "0") @Min(0) int page,
            @RequestParam(defaultValue = "12") @Min(1) @Max(50) int size) {
        return service.search(new EventSearch(category, city, q, from, to, featured), page, size);
    }

    @Operation(summary = "Fiche d'un événement et ses séances à venir")
    @GetMapping("/{slug}")
    EventDetails get(@PathVariable String slug) {
        return service.getPublishedBySlug(slug);
    }

    @PostMapping
    ResponseEntity<EventDetails> create(@Valid @RequestBody EventRequest request) {
        EventDetails created = service.create(request);
        return ResponseEntity.created(URI.create("/api/v1/events/" + created.slug())).body(created);
    }

    @PutMapping("/{id}")
    EventDetails update(@PathVariable UUID id, @Valid @RequestBody EventRequest request) {
        return service.update(id, request);
    }

    @DeleteMapping("/{id}")
    ResponseEntity<Void> delete(@PathVariable UUID id) {
        service.delete(id);
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Ajoute une séance (lieu, date, grille tarifaire)")
    @PostMapping("/{id}/performances")
    ResponseEntity<PerformanceResponse> addPerformance(@PathVariable UUID id,
            @Valid @RequestBody PerformanceRequest request) {
        PerformanceResponse created = service.addPerformance(id, request);
        return ResponseEntity.status(201).body(created);
    }

    @DeleteMapping("/{id}/performances/{performanceId}")
    ResponseEntity<Void> removePerformance(@PathVariable UUID id, @PathVariable UUID performanceId) {
        service.removePerformance(id, performanceId);
        return ResponseEntity.noContent().build();
    }
}
