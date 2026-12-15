package fr.guichet.payment.payment;

/** PENDING / PROCESSING : en cours. SUCCEEDED : payé. CANCELED : abandonné. REFUNDED : remboursé. */
public enum PaymentStatus {
    PENDING, PROCESSING, SUCCEEDED, CANCELED, REFUNDED;

    boolean isOpen() {
        return this == PENDING || this == PROCESSING;
    }
}
