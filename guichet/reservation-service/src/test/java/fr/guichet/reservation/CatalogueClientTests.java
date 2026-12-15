package fr.guichet.reservation;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.UUID;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import fr.guichet.reservation.catalogue.CatalogueClient;
import fr.guichet.reservation.catalogue.CatalogueProperties;
import fr.guichet.reservation.catalogue.CataloguePerformance;
import fr.guichet.reservation.common.UpstreamUnavailableException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Le client lit la réponse réelle du catalogue (champs en plus compris) et traduit ses erreurs. */
class CatalogueClientTests {

    static final UUID KNOWN = UUID.fromString("11111111-1111-1111-1111-111111111111");
    static final UUID BROKEN = UUID.fromString("22222222-2222-2222-2222-222222222222");

    HttpServer server;
    CatalogueClient client;

    @BeforeEach
    void startCatalogue() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/api/v1/performances/", exchange -> {
            String path = exchange.getRequestURI().getPath();
            int status = path.endsWith(KNOWN.toString()) ? 200 : path.endsWith(BROKEN.toString()) ? 500 : 404;
            byte[] body = (status == 200 ? """
                    {"id": "%s", "startsAt": "2099-06-21T19:00:00Z", "status": "SCHEDULED",
                     "venue": {"id": "33333333-3333-3333-3333-333333333333", "name": "L'Olympia",
                               "address": "28 Boulevard des Capucines", "postalCode": "75009", "city": "Paris",
                               "capacity": 1996},
                     "priceTiers": [{"label": "Placement libre", "priceCents": 3900}],
                     "minPriceCents": 3900, "currency": "EUR",
                     "event": {"id": "44444444-4444-4444-4444-444444444444", "slug": "les-echos-du-vent",
                               "title": "Les Échos du Vent", "subtitle": null, "category": "CONCERT",
                               "categoryLabel": "Concert", "status": "PUBLISHED"}}
                    """.formatted(KNOWN) : "{}").getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        server.start();
        client = clientFor(URI.create("http://127.0.0.1:" + server.getAddress().getPort()));
    }

    @AfterEach
    void stopCatalogue() {
        server.stop(0);
    }

    @Test
    void readsAPerformanceFromTheCatalogue() {
        CataloguePerformance performance = client.findPerformance(KNOWN).orElseThrow();
        assertThat(performance.venue().capacity()).isEqualTo(1996);
        assertThat(performance.tier("Placement libre")).map(CataloguePerformance.PriceTier::priceCents).contains(3900);
        assertThat(performance.event().title()).isEqualTo("Les Échos du Vent");
        assertThat(performance.isScheduled()).isTrue();
        assertThat(performance.isEventPublished()).isTrue();
    }

    @Test
    void returnsEmptyForAnUnknownPerformance() {
        assertThat(client.findPerformance(UUID.randomUUID())).isEmpty();
    }

    @Test
    void reportsTheCatalogueAsUnavailableOnServerErrorsAndWhenUnreachable() {
        assertThatThrownBy(() -> client.findPerformance(BROKEN)).isInstanceOf(UpstreamUnavailableException.class);

        CatalogueClient offline = clientFor(URI.create("http://127.0.0.1:1"));
        assertThatThrownBy(() -> offline.findPerformance(KNOWN)).isInstanceOf(UpstreamUnavailableException.class);
    }

    private static CatalogueClient clientFor(URI url) {
        return new CatalogueClient(new CatalogueProperties(url, Duration.ofSeconds(1), Duration.ofSeconds(2)));
    }
}
