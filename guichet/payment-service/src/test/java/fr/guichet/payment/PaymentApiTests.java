package fr.guichet.payment;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.assertj.MockMvcTester;
import org.springframework.test.web.servlet.assertj.MvcTestResult;

import static org.assertj.core.api.Assertions.assertThat;

/** API sur PostgreSQL (Testcontainers), le prestataire étant simulé en mémoire. */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ TestcontainersConfiguration.class, PaymentApiTests.FakeGatewayConfiguration.class })
class PaymentApiTests {

    @TestConfiguration(proxyBeanMethods = false)
    static class FakeGatewayConfiguration {

        @Bean
        @Primary
        FakePaymentGateway fakePaymentGateway() {
            return new FakePaymentGateway();
        }
    }

    @Autowired
    MockMvcTester mvc;

    @Autowired
    FakePaymentGateway gateway;

    String reference;

    /** Une référence de réservation neuve par test (format XXXX-XXXX). */
    @BeforeEach
    void newReference() {
        String random = java.util.UUID.randomUUID().toString().replace("-", "").toUpperCase();
        reference = random.substring(0, 4) + "-" + random.substring(4, 8);
    }

    @Test
    void createsAPaymentOnceAndGivesTheClientSecretWhilePending() throws Exception {
        MvcTestResult created = create(reference, 7800);
        assertThat(created).hasStatus(HttpStatus.CREATED);
        var json = assertThat(created).bodyJson();
        json.extractingPath("$.status").asString().isEqualTo("PENDING");
        json.extractingPath("$.clientSecret").asString().endsWith("_secret_test");
        String intentId = JsonPath.read(created.getResponse().getContentAsString(), "$.providerPaymentId");

        assertThat(create(reference, 7800)).hasStatus(HttpStatus.CREATED).bodyJson()
                .extractingPath("$.providerPaymentId").asString().isEqualTo(intentId);
        assertThat(create(reference, 9900)).hasStatus(HttpStatus.CONFLICT);
    }

    @Test
    void reportsASucceededPaymentWithoutClientSecret() throws Exception {
        String intentId = intentOf(create(reference, 3900));
        gateway.pay(intentId);

        var json = assertThat(mvc.get().uri("/api/v1/payments/{ref}", reference)).hasStatusOk().bodyJson();
        json.extractingPath("$.status").asString().isEqualTo("SUCCEEDED");
        json.extractingPath("$.clientSecret").isNull();
    }

    @Test
    void cancelsAnOpenPaymentButNeverAPaidOne() throws Exception {
        create(reference, 3900);
        assertThat(mvc.post().uri("/api/v1/payments/{ref}/cancellation", reference)).hasStatusOk()
                .bodyJson().extractingPath("$.status").asString().isEqualTo("CANCELED");

        newReference();
        gateway.pay(intentOf(create(reference, 3900)));
        assertThat(mvc.post().uri("/api/v1/payments/{ref}/cancellation", reference)).hasStatusOk()
                .bodyJson().extractingPath("$.status").asString().isEqualTo("SUCCEEDED");
    }

    @Test
    void refundsAPaidPaymentOnlyOnce() throws Exception {
        gateway.pay(intentOf(create(reference, 3900)));
        int before = gateway.refunds.get();

        assertThat(mvc.post().uri("/api/v1/payments/{ref}/refund", reference)).hasStatusOk()
                .bodyJson().extractingPath("$.status").asString().isEqualTo("REFUNDED");
        assertThat(mvc.post().uri("/api/v1/payments/{ref}/refund", reference)).hasStatusOk();
        assertThat(gateway.refunds.get() - before).isEqualTo(1);
    }

    @Test
    void refusesToRefundAnUnpaidPayment() {
        create(reference, 3900);
        assertThat(mvc.post().uri("/api/v1/payments/{ref}/refund", reference)).hasStatus(HttpStatus.CONFLICT);
        assertThat(mvc.get().uri("/api/v1/payments/{ref}", "ZZZZ-ZZZZ")).hasStatus(HttpStatus.NOT_FOUND);
    }

    @Test
    void validatesRequests() {
        assertThat(mvc.post().uri("/api/v1/payments").contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"reservationReference": "ABCD-EFGH", "amountCents": 0, "currency": "eur",
                         "customerEmail": "x", "description": "x"}
                        """))
                .hasStatus(HttpStatus.BAD_REQUEST)
                .bodyJson().extractingPath("$.errors.amountCents").isNotNull();
    }

    @Test
    void exposesHealthProbesAndOpenApi() {
        assertThat(mvc.get().uri("/actuator/health/readiness")).hasStatusOk();
        assertThat(mvc.get().uri("/v3/api-docs")).hasStatusOk().bodyJson()
                .extractingPath("$.info.title").asString().isEqualTo("Guichet — API Paiement");
    }

    private MvcTestResult create(String ref, int amountCents) {
        return mvc.post().uri("/api/v1/payments").contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"reservationReference": "%s", "amountCents": %d, "currency": "EUR",
                         "customerEmail": "ada@example.org", "description": "Nova Lune — 2 places"}
                        """.formatted(ref, amountCents))
                .exchange();
    }

    private static String intentOf(MvcTestResult result) throws Exception {
        return JsonPath.read(result.getResponse().getContentAsString(), "$.providerPaymentId");
    }
}
