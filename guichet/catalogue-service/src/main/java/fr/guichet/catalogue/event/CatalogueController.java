package fr.guichet.catalogue.event;

import java.util.List;

import fr.guichet.catalogue.event.CatalogueViews.CategoryResponse;

import io.swagger.v3.oas.annotations.tags.Tag;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Données de navigation du catalogue (filtres). */
@Tag(name = "Navigation")
@RestController
@RequestMapping("/api/v1")
class CatalogueController {

    private final EventService service;

    CatalogueController(EventService service) {
        this.service = service;
    }

    @GetMapping("/categories")
    List<CategoryResponse> categories() {
        return service.categories();
    }

    @GetMapping("/cities")
    List<String> cities() {
        return service.cities();
    }
}
