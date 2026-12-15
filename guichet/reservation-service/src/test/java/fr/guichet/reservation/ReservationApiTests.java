package fr.guichet.reservation;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;

import fr.guichet.reservation.catalogue.CatalogueClient;
import fr.guichet.reservation.catalogue.CataloguePerformance;
import fr.guichet.reservation.catalogue.CataloguePerformance.Event;
import fr.guichet.reservation.catalogue.CataloguePerformance.PriceTier;
import fr.guichet.reservation.catalogue.CataloguePerformance.Venue;
import fr.guichet.reservation.common.UpstreamUnavailableException;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.BDDMockito.given;

/**
 * Tests de bout en bout de l'API sur PostgreSQL (Testcontainers), le catalogue étant simulé.
 * Les tests ne sont pas transactionnels (la prise de places doit être réellement validée en base) :
 * chacun travaille sur sa propre séance, d'identifiant aléatoire.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class ReservationApiTests {

    @Autowired
    MockMvcTester mvc;

    @MockitoBean
    CatalogueClient catalogue;

    @Test
    void reservesSeatsAtCataloguePricesAndCountsThem() {
        CataloguePerformance performance = performance(100);

        MvcTestResult created = reserve(performance.id(), "Fosse", 2, "Carré or", 1);
        assertThat(created).hasStatus(HttpStatus.CREATED);
        var json = assertThat(created).bodyJson();
        json.extractingPath("$.reference").asString().matches("[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}");
        json.extractingPath("$.status").asString().isEqualTo("CONFIRMED");
        json.extractingPath("$.seats").asNumber().isEqualTo(3);
        json.extractingPath("$.totalCents").asNumber().isEqualTo(2 * 4500 + 8900);
        json.extractingPath("$.lines[1].subtotalCents").asNumber().isEqualTo(8900);
        json.extractingPath("$.eventTitle").asString().isEqualTo("Nova Lune");
        json.extractingPath("$.venueAddress").asString().isEqualTo("8 Boulevard de Bercy, 75012 Paris");
        json.extractingPath("$.customer.email").asString().isEqualTo("ada@example.org");
        json.extractingPath("$.cancellable").asBoolean().isTrue();
        assertThat(created.getResponse().getHeader("Location"))
                .isEqualTo("/api/v1/reservations/" + reference(created));

        assertThat(mvc.get().uri("/api/v1/availability?performanceIds={a},{b}", performance.id(), UUID.randomUUID()))
                .hasStatusOk().bodyJson()
                .extractingPath("$[*].reservedSeats").asArray().containsExactly(3, 0);
    }

    @Test
    void refusesToSellMoreSeatsThanTheVenueHolds() {
        CataloguePerformance performance = performance(3);
        assertThat(reserve(performance.id(), "Fosse", 2)).hasStatus(HttpStatus.CREATED);

        assertThat(reserve(performance.id(), "Fosse", 2))
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson().extractingPath("$.detail").asString().isEqualTo("Il ne reste que 1 place pour cette séance.");
        assertThat(reserve(performance.id(), "Fosse", 1)).hasStatus(HttpStatus.CREATED);
        assertThat(reserve(performance.id(), "Fosse", 1))
                .hasStatus(HttpStatus.CONFLICT)
                .bodyJson().extractingPath("$.detail").asString().isEqualTo("Cette séance est complète.");
    }

    @Test
    void neverOversellsUnderConcurrentReservations() throws Exception {
        CataloguePerformance performance = performance(5);
        List<Callable<Integer>> attempts = new ArrayList<>();
        for (int i = 0; i < 20; i++) {
            attempts.add(() -> reserve(performance.id(), "Fosse", 1).getResponse().getStatus());
        }
        List<Integer> statuses = new ArrayList<>();
        try (ExecutorService executor = Executors.newFixedThreadPool(10)) {
            for (Future<Integer> result : executor.invokeAll(attempts)) {
                statuses.add(result.get());
            }
        }
        assertThat(statuses).filteredOn(s -> s == 201).hasSize(5);
        assertThat(statuses).filteredOn(s -> s == 409).hasSize(15);
        assertThat(mvc.get().uri("/api/v1/availability?performanceIds={id}", performance.id()))
                .bodyJson().extractingPath("$[0].reservedSeats").asNumber().isEqualTo(5);
    }

    @Test
    void findsAReservationByReferenceAndEmailOnly() throws Exception {
        CataloguePerformance performance = performance(100);
        String reference = reference(reserve(performance.id(), "Fosse", 1));

        assertThat(mvc.get().uri("/api/v1/reservations/{ref}?email={email}", reference, " ADA@example.org "))
                .hasStatusOk().bodyJson().extractingPath("$.reference").asString().isEqualTo(reference);
        assertThat(mvc.get().uri("/api/v1/reservations/{ref}?email={email}",
                reference.toLowerCase().replace("-", ""), "ada@example.org"))
                .hasStatusOk();
        assertThat(mvc.get().uri("/api/v1/reservations/{ref}?email={email}", reference, "eve@example.org"))
                .hasStatus(HttpStatus.NOT_FOUND)
                .hasContentType(MediaType.APPLICATION_PROBLEM_JSON);
    }

    @Test
    void cancelsOnceAndGivesTheSeatsBack() throws Exception {
        CataloguePerformance performance = performance(2);
        String reference = reference(reserve(performance.id(), "Fosse", 2));

        var cancelled = assertThat(cancel(reference, "ada@example.org")).hasStatusOk().bodyJson();
        cancelled.extractingPath("$.status").asString().isEqualTo("CANCELLED");
        cancelled.extractingPath("$.cancellable").asBoolean().isFalse();
        cancelled.extractingPath("$.cancelledAt").isNotNull();

        assertThat(cancel(reference, "ada@example.org")).hasStatus(HttpStatus.CONFLICT);
        assertThat(cancel(reference, "eve@example.org")).hasStatus(HttpStatus.NOT_FOUND);
        assertThat(reserve(performance.id(), "Fosse", 2)).hasStatus(HttpStatus.CREATED);
    }

    @Test
    void refusesPerformancesThatCannotBeBooked() {
        CataloguePerformance soldOut = performance(100, "SOLD_OUT", "PUBLISHED", future());
        CataloguePerformance cancelledEvent = performance(100, "SCHEDULED", "CANCELLED", future());
        CataloguePerformance started = performance(100, "SCHEDULED", "PUBLISHED",
                Instant.now().minus(1, ChronoUnit.HOURS));

        assertThat(reserve(soldOut.id(), "Fosse", 1)).hasStatus(HttpStatus.CONFLICT)
                .bodyJson().extractingPath("$.detail").asString().isEqualTo("Cette séance est complète.");
        assertThat(reserve(cancelledEvent.id(), "Fosse", 1)).hasStatus(HttpStatus.CONFLICT);
        assertThat(reserve(started.id(), "Fosse", 1)).hasStatus(HttpStatus.CONFLICT)
                .bodyJson().extractingPath("$.detail").asString().isEqualTo("Cette séance a déjà commencé.");
        assertThat(reserve(UUID.randomUUID(), "Fosse", 1)).hasStatus(HttpStatus.NOT_FOUND);
    }

    @Test
    void rejectsUnknownTiersDuplicatesAndTooManySeats() {
        CataloguePerformance performance = performance(100);

        assertThat(reserve(performance.id(), "Balcon", 1)).hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson().extractingPath("$.detail").asString().contains("Balcon");
        assertThat(reserve(performance.id(), "Fosse", 1, "Fosse", 1)).hasStatus(HttpStatus.BAD_REQUEST);
        assertThat(reserve(performance.id(), "Fosse", 6, "Carré or", 5)).hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson().extractingPath("$.detail").asString().isEqualTo("10 places au plus par réservation.");
    }

    @Test
    void rejectsInvalidRequestsWithFieldErrors() {
        var json = assertThat(mvc.post().uri("/api/v1/reservations")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"performanceId": "%s", "customer": {"firstName": "", "lastName": "Lovelace",
                         "email": "pas-un-email"}, "items": []}
                        """.formatted(UUID.randomUUID())))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson();
        json.extractingPath("$.errors['customer.firstName']").asString().isEqualTo("prénom obligatoire");
        json.extractingPath("$.errors['customer.email']").asString().isEqualTo("adresse e-mail invalide");
        json.extractingPath("$.errors.items").asString().isEqualTo("choisissez au moins une place");
    }

    @Test
    void answers503WhenTheCatalogueIsDown() {
        UUID id = UUID.randomUUID();
        given(catalogue.findPerformance(id)).willThrow(
                new UpstreamUnavailableException("Le catalogue ne répond pas.", null));

        assertThat(reserve(id, "Fosse", 1)).hasStatus(HttpStatus.SERVICE_UNAVAILABLE);
    }

    @Test
    void exposesHealthProbesAndOpenApi() {
        assertThat(mvc.get().uri("/actuator/health/readiness")).hasStatusOk();
        assertThat(mvc.get().uri("/v3/api-docs")).hasStatusOk().bodyJson()
                .extractingPath("$.info.title").asString().isEqualTo("Guichet — API Réservation");
    }

    private CataloguePerformance performance(int capacity) {
        return performance(capacity, "SCHEDULED", "PUBLISHED", future());
    }

    private CataloguePerformance performance(int capacity, String status, String eventStatus, Instant startsAt) {
        CataloguePerformance performance = new CataloguePerformance(UUID.randomUUID(), startsAt, status,
                new Venue("Accor Arena", "8 Boulevard de Bercy", "75012", "Paris", capacity),
                List.of(new PriceTier("Fosse", 4500), new PriceTier("Carré or", 8900)), "EUR",
                new Event("nova-lune-orbites", "Nova Lune", eventStatus));
        given(catalogue.findPerformance(performance.id())).willReturn(Optional.of(performance));
        return performance;
    }

    private static Instant future() {
        return Instant.now().plus(30, ChronoUnit.DAYS);
    }

    /** reserve(id, "Fosse", 2, "Carré or", 1) */
    private MvcTestResult reserve(UUID performanceId, Object... tiersAndQuantities) {
        StringBuilder items = new StringBuilder();
        for (int i = 0; i < tiersAndQuantities.length; i += 2) {
            items.append(i == 0 ? "" : ",")
                    .append("{\"tier\": \"%s\", \"quantity\": %d}".formatted(tiersAndQuantities[i],
                            tiersAndQuantities[i + 1]));
        }
        return mvc.post().uri("/api/v1/reservations")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"performanceId": "%s",
                         "customer": {"firstName": " Ada ", "lastName": "Lovelace", "email": "Ada@Example.org"},
                         "items": [%s]}
                        """.formatted(performanceId, items))
                .exchange();
    }

    private MvcTestResult cancel(String reference, String email) {
        return mvc.post().uri("/api/v1/reservations/{ref}/cancellation", reference)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\": \"%s\"}".formatted(email))
                .exchange();
    }

    private static String reference(MvcTestResult result) {
        try {
            return JsonPath.read(result.getResponse().getContentAsString(), "$.reference");
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }
}
