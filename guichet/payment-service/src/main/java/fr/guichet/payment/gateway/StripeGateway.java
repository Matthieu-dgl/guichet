package fr.guichet.payment.gateway;

import com.stripe.StripeClient;
import com.stripe.exception.InvalidRequestException;
import com.stripe.exception.StripeException;
import com.stripe.model.PaymentIntent;
import com.stripe.net.RequestOptions;
import com.stripe.param.PaymentIntentCreateParams;
import com.stripe.param.RefundCreateParams;

import fr.guichet.payment.common.ProviderUnavailableException;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/** Paiements par Stripe (PaymentIntents), affichés dans le site par le Payment Element. */
@Component
class StripeGateway implements PaymentGateway {

    private static final Logger log = LoggerFactory.getLogger(StripeGateway.class);

    private final StripeClient stripe;

    StripeGateway(StripeProperties properties) {
        if (!properties.configured()) {
            log.warn("STRIPE_SECRET_KEY absente : les paiements seront refusés (503).");
        } else if (!properties.secretKey().startsWith("sk_test_")) {
            log.warn("Clé Stripe hors mode test : les paiements seront réels.");
        }
        this.stripe = properties.configured() ? new StripeClient(properties.secretKey()) : null;
    }

    @Override
    public Intent create(NewIntent request) {
        PaymentIntentCreateParams params = PaymentIntentCreateParams.builder()
                .setAmount(request.amountCents())
                .setCurrency(request.currency().toLowerCase())
                .setDescription(request.description())
                .setReceiptEmail(request.customerEmail())
                .putMetadata("reservation_reference", request.reservationReference())
                .setAutomaticPaymentMethods(PaymentIntentCreateParams.AutomaticPaymentMethods.builder()
                        .setEnabled(true)
                        .build())
                .build();
        RequestOptions options = RequestOptions.builder().setIdempotencyKey(request.idempotencyKey()).build();
        return call(() -> toIntent(client().v1().paymentIntents().create(params, options)));
    }

    @Override
    public Intent retrieve(String intentId) {
        return call(() -> toIntent(client().v1().paymentIntents().retrieve(intentId)));
    }

    @Override
    public Intent cancel(String intentId) {
        return call(() -> {
            try {
                return toIntent(client().v1().paymentIntents().cancel(intentId));
            } catch (InvalidRequestException e) {
                // Déjà payé ou déjà annulé : Stripe refuse l'annulation, on renvoie l'état réel
                PaymentIntent current = client().v1().paymentIntents().retrieve(intentId);
                if ("succeeded".equals(current.getStatus()) || "canceled".equals(current.getStatus())) {
                    return toIntent(current);
                }
                throw e;
            }
        });
    }

    @Override
    public void refund(String intentId, String idempotencyKey) {
        RefundCreateParams params = RefundCreateParams.builder().setPaymentIntent(intentId).build();
        RequestOptions options = RequestOptions.builder().setIdempotencyKey(idempotencyKey).build();
        call(() -> client().v1().refunds().create(params, options));
    }

    private StripeClient client() {
        if (stripe == null) {
            throw new ProviderUnavailableException("Le paiement n'est pas configuré (clé Stripe absente).", null);
        }
        return stripe;
    }

    private static Intent toIntent(PaymentIntent intent) {
        IntentStatus status = switch (intent.getStatus()) {
            case "succeeded" -> IntentStatus.SUCCEEDED;
            case "canceled" -> IntentStatus.CANCELED;
            case "processing" -> IntentStatus.PROCESSING;
            default -> IntentStatus.PENDING;
        };
        return new Intent(intent.getId(), status, intent.getClientSecret());
    }

    private static <T> T call(StripeCall<T> call) {
        try {
            return call.run();
        } catch (StripeException e) {
            log.warn("Appel Stripe en échec : {} ({})", e.getMessage(), e.getCode());
            throw new ProviderUnavailableException("Le prestataire de paiement ne répond pas : réessayez.", e);
        }
    }

    @FunctionalInterface
    private interface StripeCall<T> {
        T run() throws StripeException;
    }
}
