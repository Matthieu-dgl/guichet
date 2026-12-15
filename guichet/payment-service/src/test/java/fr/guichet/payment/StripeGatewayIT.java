package fr.guichet.payment;

import com.stripe.StripeClient;
import com.stripe.param.PaymentIntentConfirmParams;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;

import fr.guichet.payment.gateway.PaymentGateway;
import fr.guichet.payment.gateway.PaymentGateway.Intent;
import fr.guichet.payment.gateway.PaymentGateway.IntentStatus;
import fr.guichet.payment.gateway.PaymentGateway.NewIntent;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Contre la vraie API Stripe, en mode test : lancé seulement si STRIPE_SECRET_KEY (sk_test_...) est
 * définie. Le paiement est confirmé côté serveur avec la carte de test pm_card_visa.
 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
@EnabledIfEnvironmentVariable(named = "STRIPE_SECRET_KEY", matches = "sk_test_.+")
class StripeGatewayIT {

    @Autowired
    PaymentGateway gateway;

    @Value("${guichet.stripe.secret-key}")
    String secretKey;

    @Test
    void createsPaysCancelsAndRefundsWithStripeTestMode() throws Exception {
        String reference = "IT" + System.nanoTime();
        Intent intent = gateway.create(new NewIntent(3900, "EUR", "ada@example.org", "Test Guichet", reference,
                "guichet-it-" + reference));
        assertThat(intent.id()).startsWith("pi_");
        assertThat(intent.status()).isEqualTo(IntentStatus.PENDING);
        assertThat(intent.clientSecret()).startsWith(intent.id() + "_secret_");

        new StripeClient(secretKey).v1().paymentIntents().confirm(intent.id(), PaymentIntentConfirmParams.builder()
                .setPaymentMethod("pm_card_visa")
                .setReturnUrl("https://example.org/retour")
                .build());
        assertThat(gateway.retrieve(intent.id()).status()).isEqualTo(IntentStatus.SUCCEEDED);
        assertThat(gateway.cancel(intent.id()).status()).isEqualTo(IntentStatus.SUCCEEDED);
        gateway.refund(intent.id(), "guichet-it-refund-" + reference);
        gateway.refund(intent.id(), "guichet-it-refund-" + reference);

        Intent abandoned = gateway.create(new NewIntent(1800, "EUR", "ada@example.org", "Test Guichet",
                reference + "b", "guichet-it-" + reference + "b"));
        assertThat(gateway.cancel(abandoned.id()).status()).isEqualTo(IntentStatus.CANCELED);
    }
}
