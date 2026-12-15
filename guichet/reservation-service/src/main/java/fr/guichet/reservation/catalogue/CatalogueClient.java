package fr.guichet.reservation.catalogue;

import java.net.http.HttpClient;
import java.util.Optional;
import java.util.UUID;

import fr.guichet.reservation.common.UpstreamUnavailableException;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/** Lit les séances dans le service catalogue : il fait foi pour les tarifs, la date et la capacité. */
@Component
public class CatalogueClient {

    private final RestClient http;

    public CatalogueClient(CatalogueProperties properties) {
        HttpClient client = HttpClient.newBuilder().connectTimeout(properties.connectTimeout()).build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(client);
        factory.setReadTimeout(properties.readTimeout());
        this.http = RestClient.builder()
                .baseUrl(properties.url().toString())
                .requestFactory(factory)
                .defaultHeader("Accept", MediaType.APPLICATION_JSON_VALUE)
                .build();
    }

    /** Vide si la séance n'existe pas (ou appartient à un brouillon). */
    public Optional<CataloguePerformance> findPerformance(UUID id) {
        try {
            return Optional.ofNullable(http.get()
                    .uri("/api/v1/performances/{id}", id)
                    .retrieve()
                    .body(CataloguePerformance.class));
        } catch (HttpClientErrorException e) {
            if (e.getStatusCode() == HttpStatus.NOT_FOUND) {
                return Optional.empty();
            }
            throw unavailable(e);
        } catch (RestClientException e) {
            throw unavailable(e);
        }
    }

    private static UpstreamUnavailableException unavailable(Exception cause) {
        return new UpstreamUnavailableException("Le catalogue ne répond pas : réessayez dans quelques instants.",
                cause);
    }
}
