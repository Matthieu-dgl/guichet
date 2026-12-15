package fr.guichet.catalogue.event;

import java.util.UUID;

import fr.guichet.catalogue.event.CatalogueViews.PerformanceDetails;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Séances")
@RestController
@RequestMapping("/api/v1/performances")
class PerformanceController {

    private final EventService service;

    PerformanceController(EventService service) {
        this.service = service;
    }

    @Operation(summary = "Une séance et son événement : tarifs, lieu (capacité), statut")
    @GetMapping("/{id}")
    PerformanceDetails get(@PathVariable UUID id) {
        return service.getPublicPerformance(id);
    }
}
