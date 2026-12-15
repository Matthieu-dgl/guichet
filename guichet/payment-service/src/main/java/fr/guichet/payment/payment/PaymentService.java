package fr.guichet.payment.payment;

import java.time.Clock;

import fr.guichet.payment.common.ConflictException;
import fr.guichet.payment.common.NotFoundException;
import fr.guichet.payment.gateway.PaymentGateway;
import fr.guichet.payment.gateway.PaymentGateway.Intent;
import fr.guichet.payment.gateway.PaymentGateway.IntentStatus;
import fr.guichet.payment.gateway.PaymentGateway.NewIntent;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Paiements des réservations. L'état fait foi chez le prestataire : chaque lecture d'un paiement
 * en cours le resynchronise (pas de webhook, le cluster n'étant pas joignable depuis Stripe).
 * Les opérations sur un même paiement sont sérialisées par un verrou de ligne.
 */
@Service
@Transactional
public class PaymentService {

    private final PaymentRepository payments;
    private final PaymentGateway gateway;
    private final Clock clock;

    PaymentService(PaymentRepository payments, PaymentGateway gateway, Clock clock) {
        this.payments = payments;
        this.gateway = gateway;
        this.clock = clock;
    }

    /** Rejouable : une seconde demande pour la même réservation renvoie le paiement existant. */
    public PaymentResponse create(PaymentRequest request) {
        var existing = payments.findForUpdateByReservationReference(request.reservationReference());
        if (existing.isPresent()) {
            if (!existing.get().sameAmount(request)) {
                throw new ConflictException("Un paiement d'un autre montant existe déjà pour cette réservation.");
            }
            return refreshed(existing.get());
        }
        Intent intent = gateway.create(new NewIntent(request.amountCents(), request.currency(),
                request.customerEmail(), request.description(), request.reservationReference(),
                "guichet-payment-" + request.reservationReference()));
        Payment payment = payments.save(new Payment(request, intent.id(), intent.status(), clock.instant()));
        return PaymentResponse.of(payment, intent.clientSecret());
    }

    public PaymentResponse get(String reference) {
        return refreshed(lock(reference));
    }

    /** Abandonne un paiement non abouti. S'il a abouti entre-temps, il est renvoyé payé, pas annulé. */
    public PaymentResponse cancel(String reference) {
        Payment payment = lock(reference);
        if (payment.getStatus().isOpen()) {
            payment.sync(gateway.cancel(payment.getProviderPaymentId()).status(), clock.instant());
        }
        return PaymentResponse.of(payment, null);
    }

    public PaymentResponse refund(String reference) {
        Payment payment = lock(reference);
        if (payment.getStatus().isOpen()) {
            payment.sync(gateway.retrieve(payment.getProviderPaymentId()).status(), clock.instant());
        }
        switch (payment.getStatus()) {
            case REFUNDED -> {
                // déjà fait : rien à rejouer
            }
            case SUCCEEDED -> {
                gateway.refund(payment.getProviderPaymentId(), "guichet-refund-" + reference);
                payment.markRefunded(clock.instant());
            }
            default -> throw new ConflictException("Ce paiement n'a pas abouti : il n'y a rien à rembourser.");
        }
        return PaymentResponse.of(payment, null);
    }

    private PaymentResponse refreshed(Payment payment) {
        if (!payment.getStatus().isOpen()) {
            return PaymentResponse.of(payment, null);
        }
        Intent intent = gateway.retrieve(payment.getProviderPaymentId());
        payment.sync(intent.status(), clock.instant());
        return PaymentResponse.of(payment, intent.status() == IntentStatus.PENDING ? intent.clientSecret() : null);
    }

    private Payment lock(String reference) {
        return payments.findForUpdateByReservationReference(reference)
                .orElseThrow(() -> new NotFoundException("Aucun paiement pour la réservation " + reference));
    }
}
