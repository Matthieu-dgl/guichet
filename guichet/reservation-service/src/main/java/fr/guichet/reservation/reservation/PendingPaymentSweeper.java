package fr.guichet.reservation.reservation;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Toutes les 30 s : confirme les réservations payées, fait expirer celles qui ne l'ont pas été à temps. */
@Component
class PendingPaymentSweeper {

    private final ReservationService service;

    PendingPaymentSweeper(ReservationService service) {
        this.service = service;
    }

    @Scheduled(fixedDelayString = "${guichet.reservation.sweep-interval:PT30S}",
            initialDelayString = "${guichet.reservation.sweep-interval:PT30S}")
    void sweep() {
        service.sweepPendingPayments();
    }
}
