package fr.guichet.reservation.reservation;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import jakarta.persistence.LockModeType;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

public interface ReservationRepository extends JpaRepository<Reservation, UUID> {

    Optional<Reservation> findByReference(String reference);

    /** Verrou de ligne : deux annulations simultanées ne rendent pas les places deux fois. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<Reservation> findForUpdateByReference(String reference);

    boolean existsByReference(String reference);

    /** Réservations en attente de paiement, les plus anciennes échéances d'abord. */
    @Query("""
            select r.reference from Reservation r
            where r.status = fr.guichet.reservation.reservation.ReservationStatus.PENDING_PAYMENT
            order by r.expiresAt
            """)
    List<String> findPendingReferences(Limit limit);
}
