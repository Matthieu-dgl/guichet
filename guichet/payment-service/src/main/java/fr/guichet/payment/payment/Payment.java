package fr.guichet.payment.payment;

import java.time.Instant;
import java.util.UUID;

import fr.guichet.payment.gateway.PaymentGateway.IntentStatus;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** Le paiement d'une réservation, adossé à un PaymentIntent du prestataire. */
@Entity
@Table(name = "payment")
public class Payment {

    @Id
    private UUID id;

    @Column(name = "reservation_reference", nullable = false, unique = true, length = 9)
    private String reservationReference;

    @Column(name = "amount_cents", nullable = false)
    private int amountCents;

    @Column(nullable = false, length = 3)
    private String currency;

    @Column(name = "customer_email", nullable = false, length = 254)
    private String customerEmail;

    @Column(nullable = false)
    private String description;

    @Column(name = "provider_payment_id", nullable = false, unique = true)
    private String providerPaymentId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private PaymentStatus status;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Column(name = "refunded_at")
    private Instant refundedAt;

    protected Payment() {
    }

    Payment(PaymentRequest request, String providerPaymentId, IntentStatus status, Instant now) {
        this.id = UUID.randomUUID();
        this.reservationReference = request.reservationReference();
        this.amountCents = request.amountCents();
        this.currency = request.currency();
        this.customerEmail = request.customerEmail();
        this.description = request.description();
        this.providerPaymentId = providerPaymentId;
        this.status = from(status);
        this.createdAt = now;
        this.updatedAt = now;
    }

    /** Reporte l'état du prestataire ; un remboursement reste un remboursement. */
    void sync(IntentStatus intent, Instant now) {
        PaymentStatus next = from(intent);
        if (status != PaymentStatus.REFUNDED && next != status) {
            status = next;
            updatedAt = now;
        }
    }

    void markRefunded(Instant now) {
        status = PaymentStatus.REFUNDED;
        refundedAt = now;
        updatedAt = now;
    }

    boolean sameAmount(PaymentRequest request) {
        return amountCents == request.amountCents() && currency.equals(request.currency());
    }

    private static PaymentStatus from(IntentStatus intent) {
        return switch (intent) {
            case PENDING -> PaymentStatus.PENDING;
            case PROCESSING -> PaymentStatus.PROCESSING;
            case SUCCEEDED -> PaymentStatus.SUCCEEDED;
            case CANCELED -> PaymentStatus.CANCELED;
        };
    }

    public String getReservationReference() {
        return reservationReference;
    }

    public int getAmountCents() {
        return amountCents;
    }

    public String getCurrency() {
        return currency;
    }

    public String getProviderPaymentId() {
        return providerPaymentId;
    }

    public PaymentStatus getStatus() {
        return status;
    }

    public Instant getRefundedAt() {
        return refundedAt;
    }
}
