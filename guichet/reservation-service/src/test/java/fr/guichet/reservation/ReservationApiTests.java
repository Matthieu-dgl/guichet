package fr.guichet.reservation;

import java.time.Duration;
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
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import fr.guichet.reservation.catalogue.CatalogueClient;
import fr.guichet.reservation.catalogue.CataloguePerformance;
import fr.guichet.reservation.catalogue.CataloguePerformance.Event;
import fr.guichet.reservation.catalogue.CataloguePerformance.PriceTier;
import fr.guichet.reservation.catalogue.CataloguePerformance.Venue;
import fr.guichet.reservation.common.UpstreamUnavailableException;
import fr.guichet.reservation.notification.NotificationClient;
import fr.guichet.reservation.notification.OutboxMessage;
import fr.guichet.reservation.notification.OutboxRelay;
import fr.guichet.reservation.notification.OutboxRepository;
import fr.guichet.reservation.payment.PaymentClient;
import fr.guichet.reservation.payment.PaymentInfo;
import fr.guichet.reservation.reservation.ReservationService;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.BDDMockito.given;
import static org.mockito.BDDMockito.willThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

/**
 * Tests de bout en bout de l'API sur PostgreSQL (Testcontainers) ; catalogue, paiement et e-mails
 * simulés. Pas de transaction de test : chaque test a sa séance et son client, d'identifiants uniques.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import({ TestcontainersConfiguration.class, ReservationApiTests.ClockConfiguration.class })
class ReservationApiTests {

    @TestConfiguration(proxyBeanMethods = false)
    static class ClockConfiguration {

        @Bean
        @Primary
        MutableClock mutableClock() {
            return new MutableClock();
        }
    }

    @Autowired
    MockMvcTester mvc;

    @Autowired
    MutableClock clock;

    @Autowired
    ReservationService service;

    @Autowired
    OutboxRelay relay;

    @Autowired
    OutboxRepository outbox;

    @MockitoBean
    CatalogueClient catalogue;

    @MockitoBean
    PaymentClient payments;

    @MockitoBean
    NotificationClient notificationClient;

    String email;

    @BeforeEach
    void setUp() {
        clock.reset();
        email = "ada+" + UUID.randomUUID().toString().substring(0, 8) + "@example.org";
        given(payments.create(anyString(), anyInt(), anyString(), anyString(), anyString()))
                .willAnswer(call -> payment(call.getArgument(0), "PENDING"));
        given(payments.get(anyString())).willAnswer(call -> Optional.of(payment(call.getArgument(0), "PENDING")));
        given(payments.cancel(anyString())).willAnswer(call -> Optional.of(payment(call.getArgument(0), "CANCELED")));
    }

    @Test
    void holdsSeatsAtCataloguePricesUntilPaymentAndCountsThem() {
        CataloguePerformance performance = performance(100);

        MvcTestResult created = reserve(performance.id(), "Fosse", 2, "Carré or", 1);
        assertThat(created).hasStatus(HttpStatus.CREATED);
        var json = assertThat(created).bodyJson();
        json.extractingPath("$.reference").asString().matches("[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}");
        json.extractingPath("$.status").asString().isEqualTo("PENDING_PAYMENT");
        json.extractingPath("$.payable").asBoolean().isTrue();
        json.extractingPath("$.expiresAt").isNotNull();
        json.extractingPath("$.seats").asNumber().isEqualTo(3);
        json.extractingPath("$.totalCents").asNumber().isEqualTo(2 * 4500 + 8900);
        json.extractingPath("$.venueAddress").asString().isEqualTo("8 Boulevard de Bercy, 75012 Paris");
        json.extractingPath("$.customer.email").asString().isEqualTo(email);
        String reference = reference(created);
        assertThat(created.getResponse().getHeader("Location")).isEqualTo("/api/v1/reservations/" + reference);
        verify(payments).create(eq(reference), eq(17900), eq("EUR"), eq(email), contains("Nova Lune — 3 places"));

        assertThat(mvc.get().uri("/api/v1/availability?performanceIds={a},{b}", performance.id(), UUID.randomUUID()))
                .hasStatusOk().bodyJson()
                .extractingPath("$[*].reservedSeats").asArray().containsExactly(3, 0);
    }

    @Test
    void givesThePaymentFormSecretWhilePending() {
        String reference = reference(reserve(performance(100).id(), "Fosse", 1));

        var json = assertThat(mvc.get().uri("/api/v1/reservations/{ref}/payment?email={email}", reference, email))
                .hasStatusOk().bodyJson();
        json.extractingPath("$.clientSecret").asString().isEqualTo("pi_" + reference + "_secret");
        json.extractingPath("$.amountCents").asNumber().isEqualTo(4500);
        json.extractingPath("$.expiresAt").isNotNull();
    }

    @Test
    void confirmsAPaidReservationAndSendsTheConfirmationEmail() {
        String reference = reference(reserve(performance(100).id(), "Fosse", 2));
        paid(reference);

        var json = assertThat(confirmPayment(reference)).hasStatusOk().bodyJson();
        json.extractingPath("$.status").asString().isEqualTo("CONFIRMED");
        json.extractingPath("$.paidAt").isNotNull();
        json.extractingPath("$.payable").asBoolean().isFalse();
        assertThat(confirmPayment(reference)).hasStatusOk();
        assertThat(sentTypes()).containsExactly("RESERVATION_CONFIRMED");

        relay.relay();
        verify(notificationClient).send(contains("\"reference\":\"" + reference + "\""));
        assertThat(outbox.findByRecipientOrderByCreatedAt(email)).allSatisfy(m -> assertThat(m.getSentAt()).isNotNull());
    }

    @Test
    void keepsAReservationPendingUntilThePaymentSucceeds() {
        String reference = reference(reserve(performance(100).id(), "Fosse", 1));

        assertThat(confirmPayment(reference)).hasStatusOk().bodyJson()
                .extractingPath("$.status").asString().isEqualTo("PENDING_PAYMENT");
        assertThat(sentTypes()).isEmpty();
    }

    @Test
    void expiresUnpaidReservationsAndGivesTheSeatsBack() {
        CataloguePerformance performance = performance(2);
        String reference = reference(reserve(performance.id(), "Fosse", 2));
        assertThat(reserve(performance.id(), "Fosse", 1)).hasStatus(HttpStatus.CONFLICT);

        clock.advance(Duration.ofMinutes(16));
        service.sweepPendingPayments();

        verify(payments).cancel(reference);
        assertThat(get(reference)).bodyJson().extractingPath("$.status").asString().isEqualTo("EXPIRED");
        assertThat(sentTypes()).containsExactly("RESERVATION_EXPIRED");
        assertThat(reserve(performance.id(), "Fosse", 2)).hasStatus(HttpStatus.CREATED);
    }

    @Test
    void honoursAPaymentThatSucceedsJustAsTheHoldExpires() {
        String reference = reference(reserve(performance(100).id(), "Fosse", 1));
        given(payments.cancel(reference)).willReturn(Optional.of(payment(reference, "SUCCEEDED")));

        clock.advance(Duration.ofMinutes(16));
        service.sweepPendingPayments();

        assertThat(get(reference)).bodyJson().extractingPath("$.status").asString().isEqualTo("CONFIRMED");
        assertThat(sentTypes()).containsExactly("RESERVATION_CONFIRMED");
    }

    @Test
    void confirmsPaidReservationsFoundByTheSweep() {
        String reference = reference(reserve(performance(100).id(), "Fosse", 1));
        paid(reference);

        service.sweepPendingPayments();

        assertThat(get(reference)).bodyJson().extractingPath("$.status").asString().isEqualTo("CONFIRMED");
    }

    @Test
    void refundsWhenCancellingAPaidReservation() {
        CataloguePerformance performance = performance(2);
        String reference = reference(reserve(performance.id(), "Fosse", 2));
        paid(reference);
        confirmPayment(reference);

        var json = assertThat(cancel(reference, email)).hasStatusOk().bodyJson();
        json.extractingPath("$.status").asString().isEqualTo("CANCELLED");
        json.extractingPath("$.refunded").asBoolean().isTrue();
        verify(payments).refund(reference);
        assertThat(sentTypes()).containsExactly("RESERVATION_CONFIRMED", "RESERVATION_CANCELLED");
        assertThat(reserve(performance.id(), "Fosse", 2)).hasStatus(HttpStatus.CREATED);
    }

    @Test
    void cancelsAPendingReservationOnceWithoutRefund() {
        CataloguePerformance performance = performance(2);
        String reference = reference(reserve(performance.id(), "Fosse", 2));

        var cancelled = assertThat(cancel(reference, email)).hasStatusOk().bodyJson();
        cancelled.extractingPath("$.status").asString().isEqualTo("CANCELLED");
        cancelled.extractingPath("$.refunded").asBoolean().isFalse();
        cancelled.extractingPath("$.cancellable").asBoolean().isFalse();
        verify(payments).cancel(reference);
        verify(payments, never()).refund(anyString());

        assertThat(cancel(reference, email)).hasStatus(HttpStatus.CONFLICT);
        assertThat(cancel(reference, "eve@example.org")).hasStatus(HttpStatus.NOT_FOUND);
        assertThat(reserve(performance.id(), "Fosse", 2)).hasStatus(HttpStatus.CREATED);
    }

    @Test
    void releasesTheSeatsWhenPaymentIsUnavailable() {
        CataloguePerformance performance = performance(2);
        given(payments.create(anyString(), anyInt(), anyString(), anyString(), anyString()))
                .willThrow(new UpstreamUnavailableException("Le paiement ne répond pas.", null));

        assertThat(reserve(performance.id(), "Fosse", 2)).hasStatus(HttpStatus.SERVICE_UNAVAILABLE);
        assertThat(mvc.get().uri("/api/v1/availability?performanceIds={id}", performance.id()))
                .bodyJson().extractingPath("$[0].reservedSeats").asNumber().isEqualTo(0);
    }

    @Test
    void confirmsFreeReservationsWithoutPayment() {
        CataloguePerformance performance = performance(100, "SCHEDULED", "PUBLISHED", future(),
                List.of(new PriceTier("Invitation", 0)));

        assertThat(reserve(performance.id(), "Invitation", 2)).hasStatus(HttpStatus.CREATED).bodyJson()
                .extractingPath("$.status").asString().isEqualTo("CONFIRMED");
        verify(payments, never()).create(anyString(), anyInt(), anyString(), anyString(), anyString());
        assertThat(sentTypes()).containsExactly("RESERVATION_CONFIRMED");
    }

    @Test
    void retriesEmailsLaterWhenTheNotificationServiceIsDown() {
        String reference = reference(reserve(performance(100).id(), "Fosse", 1));
        paid(reference);
        confirmPayment(reference);
        willThrow(new IllegalStateException("connexion refusée")).given(notificationClient).send(anyString());

        relay.relay();

        OutboxMessage message = outbox.findByRecipientOrderByCreatedAt(email).getFirst();
        assertThat(message.getSentAt()).isNull();
        assertThat(message.getAttempts()).isEqualTo(1);
        assertThat(message.getLastError()).isEqualTo("connexion refusée");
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
    void findsAReservationByReferenceAndEmailOnly() {
        String reference = reference(reserve(performance(100).id(), "Fosse", 1));

        assertThat(mvc.get().uri("/api/v1/reservations/{ref}?email={email}", reference, " " + email.toUpperCase() + " "))
                .hasStatusOk().bodyJson().extractingPath("$.reference").asString().isEqualTo(reference);
        assertThat(mvc.get().uri("/api/v1/reservations/{ref}?email={email}",
                reference.toLowerCase().replace("-", ""), email))
                .hasStatusOk();
        assertThat(mvc.get().uri("/api/v1/reservations/{ref}?email={email}", reference, "eve@example.org"))
                .hasStatus(HttpStatus.NOT_FOUND)
                .hasContentType(MediaType.APPLICATION_PROBLEM_JSON);
    }

    @Test
    void refusesPerformancesThatCannotBeBooked() {
        CataloguePerformance soldOut = performance(100, "SOLD_OUT", "PUBLISHED", future(), tiers());
        CataloguePerformance cancelledEvent = performance(100, "SCHEDULED", "CANCELLED", future(), tiers());
        CataloguePerformance started = performance(100, "SCHEDULED", "PUBLISHED",
                Instant.now().minus(1, ChronoUnit.HOURS), tiers());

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
        return performance(capacity, "SCHEDULED", "PUBLISHED", future(), tiers());
    }

    private static List<PriceTier> tiers() {
        return List.of(new PriceTier("Fosse", 4500), new PriceTier("Carré or", 8900));
    }

    private CataloguePerformance performance(int capacity, String status, String eventStatus, Instant startsAt,
            List<PriceTier> tiers) {
        CataloguePerformance performance = new CataloguePerformance(UUID.randomUUID(), startsAt, status,
                new Venue("Accor Arena", "8 Boulevard de Bercy", "75012", "Paris", capacity), tiers, "EUR",
                new Event("nova-lune-orbites", "Nova Lune", eventStatus));
        given(catalogue.findPerformance(performance.id())).willReturn(Optional.of(performance));
        return performance;
    }

    private static Instant future() {
        return Instant.now().plus(30, ChronoUnit.DAYS);
    }

    private static PaymentInfo payment(String reference, String status) {
        return new PaymentInfo(reference, status, 4500, "EUR",
                "PENDING".equals(status) ? "pi_" + reference + "_secret" : null);
    }

    private void paid(String reference) {
        given(payments.get(reference)).willReturn(Optional.of(payment(reference, "SUCCEEDED")));
    }

    private List<String> sentTypes() {
        return outbox.findByRecipientOrderByCreatedAt(email).stream().map(m -> m.getType().name()).toList();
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
                         "customer": {"firstName": " Ada ", "lastName": "Lovelace", "email": "%s"},
                         "items": [%s]}
                        """.formatted(performanceId, email.toUpperCase(), items))
                .exchange();
    }

    private MvcTestResult get(String reference) {
        return mvc.get().uri("/api/v1/reservations/{ref}?email={email}", reference, email).exchange();
    }

    private MvcTestResult confirmPayment(String reference) {
        return mvc.post().uri("/api/v1/reservations/{ref}/payment-confirmation", reference)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\": \"%s\"}".formatted(email))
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
