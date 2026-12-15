package fr.guichet.catalogue.venue;

import java.net.URI;
import java.util.List;
import java.util.UUID;

import jakarta.validation.Valid;

import io.swagger.v3.oas.annotations.tags.Tag;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Lieux")
@RestController
@RequestMapping("/api/v1/venues")
class VenueController {

    private final VenueService service;

    VenueController(VenueService service) {
        this.service = service;
    }

    @GetMapping
    List<VenueResponse> list() {
        return service.findAll();
    }

    @GetMapping("/{id}")
    VenueResponse get(@PathVariable UUID id) {
        return service.findById(id);
    }

    @PostMapping
    ResponseEntity<VenueResponse> create(@Valid @RequestBody VenueRequest request) {
        VenueResponse created = service.create(request);
        return ResponseEntity.created(URI.create("/api/v1/venues/" + created.id())).body(created);
    }

    @PutMapping("/{id}")
    VenueResponse update(@PathVariable UUID id, @Valid @RequestBody VenueRequest request) {
        return service.update(id, request);
    }

    @DeleteMapping("/{id}")
    ResponseEntity<Void> delete(@PathVariable UUID id) {
        service.delete(id);
        return ResponseEntity.noContent().build();
    }
}
