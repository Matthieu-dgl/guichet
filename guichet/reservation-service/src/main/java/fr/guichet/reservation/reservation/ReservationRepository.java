package fr.guichet.reservation.reservation;

import java.util.Optional;
import java.util.UUID;

import jakarta.persistence.LockModeType;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;

public interface ReservationRepository extends JpaRepository<Reservation, UUID> {

    Optional<Reservation> findByReference(String reference);

    /** Verrou de ligne : deux annulations simultanées ne rendent pas les places deux fois. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<Reservation> findForUpdateByReference(String reference);

    boolean existsByReference(String reference);
}
