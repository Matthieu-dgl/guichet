package fr.guichet.reservation.payment;

/** Un paiement vu par le service paiement. clientSecret : seulement tant que le client doit payer. */
public record PaymentInfo(String reservationReference, String status, int amountCents, String currency,
        String clientSecret) {

    public boolean succeeded() {
        return "SUCCEEDED".equals(status) || "REFUNDED".equals(status);
    }
}
