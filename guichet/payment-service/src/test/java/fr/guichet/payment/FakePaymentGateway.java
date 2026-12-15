package fr.guichet.payment;

import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

import fr.guichet.payment.gateway.PaymentGateway;

/** Prestataire en mémoire : les tests décident quand un paiement aboutit. */
class FakePaymentGateway implements PaymentGateway {

    final Map<String, IntentStatus> intents = new ConcurrentHashMap<>();
    final Map<String, String> idempotency = new ConcurrentHashMap<>();
    final AtomicInteger refunds = new AtomicInteger();

    @Override
    public Intent create(NewIntent request) {
        String id = idempotency.computeIfAbsent(request.idempotencyKey(), _ -> "pi_" + UUID.randomUUID());
        intents.putIfAbsent(id, IntentStatus.PENDING);
        return retrieve(id);
    }

    @Override
    public Intent retrieve(String intentId) {
        return new Intent(intentId, intents.get(intentId), intentId + "_secret_test");
    }

    @Override
    public Intent cancel(String intentId) {
        intents.computeIfPresent(intentId, (_, s) -> s == IntentStatus.SUCCEEDED ? s : IntentStatus.CANCELED);
        return retrieve(intentId);
    }

    @Override
    public void refund(String intentId, String idempotencyKey) {
        refunds.incrementAndGet();
    }

    void pay(String intentId) {
        intents.put(intentId, IntentStatus.SUCCEEDED);
    }
}
