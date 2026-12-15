package fr.guichet.reservation.notification;

import fr.guichet.reservation.common.HttpClients;

import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

/** Envoie un message au service notification ; une erreur HTTP lève une exception (nouvel essai plus tard). */
@Component
public class NotificationClient {

    private final RestClient http;

    public NotificationClient(NotificationProperties properties) {
        this.http = HttpClients.restClient(properties.url(), properties.connectTimeout(), properties.readTimeout());
    }

    public void send(String payload) {
        http.post()
                .uri("/api/v1/notifications")
                .contentType(MediaType.APPLICATION_JSON)
                .body(payload)
                .retrieve()
                .toBodilessEntity();
    }
}
