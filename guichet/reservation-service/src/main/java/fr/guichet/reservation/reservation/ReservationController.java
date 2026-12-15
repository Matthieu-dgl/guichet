package fr.guichet.reservation.reservation;

import java.net.URI;
import java.util.List;
import java.util.UUID;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;

import fr.guichet.reservation.reservation.ReservationViews.Availability;
import fr.guichet.reservation.reservation.ReservationViews.PaymentSession;
import fr.guichet.reservation.reservation.ReservationViews.ReservationResponse;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Réservations")
@RestController
@RequestMapping("/api/v1")
class ReservationController {

    private final ReservationService service;

    ReservationController(ReservationService service) {
        this.service = service;
    }

    @Operation(summary = "Réserve des places pour une séance (tarifs et capacité vérifiés auprès du catalogue)")
    @PostMapping("/reservations")
    ResponseEntity<ReservationResponse> create(@Valid @RequestBody ReservationRequest request) {
        ReservationResponse created = service.create(request);
        return ResponseEntity.created(URI.create("/api/v1/reservations/" + created.reference())).body(created);
    }

    @Operation(summary = "Une réservation, retrouvée par sa référence et l'e-mail du client")
    @GetMapping("/reservations/{reference}")
    ReservationResponse get(@PathVariable String reference, @RequestParam @NotBlank @Size(max = 254) String email) {
        return service.get(reference, email);
    }

    @Operation(summary = "Formulaire de paiement d'une réservation en attente (secret client Stripe)")
    @GetMapping("/reservations/{reference}/payment")
    PaymentSession payment(@PathVariable String reference, @RequestParam @NotBlank @Size(max = 254) String email) {
        return service.paymentSession(reference, email);
    }

    @Operation(summary = "Vérifie le paiement d'une réservation en attente et la confirme s'il a abouti")
    @PostMapping("/reservations/{reference}/payment-confirmation")
    ReservationResponse confirmPayment(@PathVariable String reference,
            @Valid @RequestBody OwnerRequest request) {
        return service.settle(reference, request.email());
    }

    @Operation(summary = "Annule une réservation avant le début de la séance, rend les places et rembourse")
    @PostMapping("/reservations/{reference}/cancellation")
    ReservationResponse cancel(@PathVariable String reference, @Valid @RequestBody OwnerRequest request) {
        return service.cancel(reference, request.email());
    }

    @Operation(summary = "Places déjà réservées pour des séances (la capacité est celle du lieu, au catalogue)")
    @GetMapping("/availability")
    List<Availability> availability(@RequestParam @NotEmpty @Size(max = 50) List<UUID> performanceIds) {
        return service.availability(performanceIds);
    }
}
