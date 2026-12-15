package fr.guichet.payment.payment;

import java.net.URI;

import jakarta.validation.Valid;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** API interne : appelée par le service réservation, jamais exposée au navigateur. */
@Tag(name = "Paiements")
@RestController
@RequestMapping("/api/v1/payments")
class PaymentController {

    private final PaymentService service;

    PaymentController(PaymentService service) {
        this.service = service;
    }

    @Operation(summary = "Crée le paiement d'une réservation (rejouable) et renvoie le secret client")
    @PostMapping
    ResponseEntity<PaymentResponse> create(@Valid @RequestBody PaymentRequest request) {
        PaymentResponse payment = service.create(request);
        return ResponseEntity.created(URI.create("/api/v1/payments/" + payment.reservationReference())).body(payment);
    }

    @Operation(summary = "État du paiement d'une réservation, resynchronisé avec Stripe")
    @GetMapping("/{reference}")
    PaymentResponse get(@PathVariable String reference) {
        return service.get(reference);
    }

    @Operation(summary = "Annule un paiement non abouti (renvoie SUCCEEDED s'il a abouti entre-temps)")
    @PostMapping("/{reference}/cancellation")
    PaymentResponse cancel(@PathVariable String reference) {
        return service.cancel(reference);
    }

    @Operation(summary = "Rembourse intégralement un paiement abouti (rejouable)")
    @PostMapping("/{reference}/refund")
    PaymentResponse refund(@PathVariable String reference) {
        return service.refund(reference);
    }
}
