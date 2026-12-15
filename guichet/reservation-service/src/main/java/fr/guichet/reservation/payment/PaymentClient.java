package fr.guichet.reservation.payment;

import java.util.Map;
import java.util.Optional;

import fr.guichet.reservation.common.HttpClients;
import fr.guichet.reservation.common.UpstreamUnavailableException;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/** Le service paiement (Stripe derrière lui). Toute panne devient une 503 pour l'appelant. */
@Component
public class PaymentClient {

    private final RestClient http;

    public PaymentClient(PaymentProperties properties) {
        this.http = HttpClients.restClient(properties.url(), properties.connectTimeout(), properties.readTimeout());
    }

    public PaymentInfo create(String reference, int amountCents, String currency, String email, String description) {
        return call(() -> http.post()
                .uri("/api/v1/payments")
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("reservationReference", reference, "amountCents", amountCents, "currency", currency,
                        "customerEmail", email, "description", description))
                .retrieve()
                .body(PaymentInfo.class));
    }

    /** Vide si aucun paiement n'existe pour cette réservation. */
    public Optional<PaymentInfo> get(String reference) {
        return optional(() -> http.get().uri("/api/v1/payments/{ref}", reference).retrieve().body(PaymentInfo.class));
    }

    /** Abandonne le paiement ; renvoyé SUCCEEDED s'il a abouti entre-temps. Vide s'il n'existe pas. */
    public Optional<PaymentInfo> cancel(String reference) {
        return optional(() -> http.post().uri("/api/v1/payments/{ref}/cancellation", reference).retrieve()
                .body(PaymentInfo.class));
    }

    public PaymentInfo refund(String reference) {
        return call(() -> http.post().uri("/api/v1/payments/{ref}/refund", reference).retrieve()
                .body(PaymentInfo.class));
    }

    private static Optional<PaymentInfo> optional(java.util.function.Supplier<PaymentInfo> request) {
        try {
            return Optional.ofNullable(call(request));
        } catch (UpstreamUnavailableException e) {
            if (e.getCause() instanceof HttpClientErrorException http && http.getStatusCode() == HttpStatus.NOT_FOUND) {
                return Optional.empty();
            }
            throw e;
        }
    }

    private static PaymentInfo call(java.util.function.Supplier<PaymentInfo> request) {
        try {
            return request.get();
        } catch (RestClientException e) {
            throw new UpstreamUnavailableException("Le paiement ne répond pas : réessayez dans quelques instants.", e);
        }
    }
}
