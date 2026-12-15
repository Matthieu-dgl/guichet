package fr.guichet.payment.payment;

import java.util.Optional;
import java.util.UUID;

import jakarta.persistence.LockModeType;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;

public interface PaymentRepository extends JpaRepository<Payment, UUID> {

    /** Verrou de ligne : création, annulation et remboursement d'un même paiement ne se croisent pas. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<Payment> findForUpdateByReservationReference(String reservationReference);

    Optional<Payment> findByReservationReference(String reservationReference);
}
