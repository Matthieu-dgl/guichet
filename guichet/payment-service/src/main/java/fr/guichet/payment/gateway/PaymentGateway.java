package fr.guichet.payment.gateway;

/**
 * Le prestataire de paiement, vu par le service : un "intent" par réservation, que le navigateur
 * confirme avec son secret client. Implémenté par Stripe ; simulé dans les tests.
 */
public interface PaymentGateway {

    Intent create(NewIntent request);

    Intent retrieve(String intentId);

    /** Annule un paiement non abouti. Si le paiement a abouti entre-temps, le renvoie tel quel. */
    Intent cancel(String intentId);

    /** Rembourse intégralement un paiement abouti. Rejouable : la clé d'idempotence évite un double remboursement. */
    void refund(String intentId, String idempotencyKey);

    record NewIntent(long amountCents, String currency, String customerEmail, String description,
            String reservationReference, String idempotencyKey) {
    }

    record Intent(String id, IntentStatus status, String clientSecret) {
    }

    /** États Stripe ramenés à ce qui compte pour une réservation. */
    enum IntentStatus {
        /** En attente du client (moyen de paiement, 3-D Secure...) */
        PENDING,
        /** Paiement en cours de traitement chez la banque */
        PROCESSING,
        SUCCEEDED,
        CANCELED
    }
}
