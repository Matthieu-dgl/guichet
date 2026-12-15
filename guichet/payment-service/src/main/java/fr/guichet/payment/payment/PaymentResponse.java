package fr.guichet.payment.payment;

/**
 * Un paiement. clientSecret n'est présent que tant que le client doit payer : le navigateur
 * s'en sert pour afficher le formulaire Stripe (Payment Element) et confirmer le paiement.
 */
public record PaymentResponse(
        String reservationReference,
        PaymentStatus status,
        int amountCents,
        String currency,
        String providerPaymentId,
        String clientSecret) {

    static PaymentResponse of(Payment payment, String clientSecret) {
        return new PaymentResponse(payment.getReservationReference(), payment.getStatus(), payment.getAmountCents(),
                payment.getCurrency(), payment.getProviderPaymentId(),
                payment.getStatus() == PaymentStatus.PENDING ? clientSecret : null);
    }
}
