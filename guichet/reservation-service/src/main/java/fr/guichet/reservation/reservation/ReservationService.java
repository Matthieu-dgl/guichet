package fr.guichet.reservation.reservation;

import java.time.Clock;
import java.time.Instant;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import fr.guichet.reservation.catalogue.CatalogueClient;
import fr.guichet.reservation.catalogue.CataloguePerformance;
import fr.guichet.reservation.common.ConflictException;
import fr.guichet.reservation.common.InvalidRequestException;
import fr.guichet.reservation.common.NotFoundException;
import fr.guichet.reservation.common.UpstreamUnavailableException;
import fr.guichet.reservation.notification.NotificationPublisher;
import fr.guichet.reservation.notification.NotificationType;
import fr.guichet.reservation.payment.PaymentClient;
import fr.guichet.reservation.payment.PaymentInfo;
import fr.guichet.reservation.reservation.Reservation.Customer;
import fr.guichet.reservation.reservation.ReservationRequest.ItemRequest;
import fr.guichet.reservation.reservation.ReservationViews.Availability;
import fr.guichet.reservation.reservation.ReservationViews.PaymentSession;
import fr.guichet.reservation.reservation.ReservationViews.ReservationResponse;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.Limit;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Réserve des places en s'appuyant sur le catalogue (tarifs, date, capacité du lieu) et le service
 * paiement. Une réservation payante bloque ses places en attendant le paiement ; elle est confirmée
 * quand le paiement aboutit, ou expire (places rendues) à l'échéance. Chaque changement d'état d'une
 * réservation se fait sous verrou de ligne, et l'e-mail correspondant part dans la même transaction.
 */
@Service
public class ReservationService {

    private static final Logger log = LoggerFactory.getLogger(ReservationService.class);

    private final ReservationRepository reservations;
    private final PerformanceInventoryRepository inventory;
    private final CatalogueClient catalogue;
    private final PaymentClient payments;
    private final NotificationPublisher notifications;
    private final ReservationProperties properties;
    private final TransactionTemplate transaction;
    private final TransactionTemplate readOnly;
    private final Clock clock;

    ReservationService(ReservationRepository reservations, PerformanceInventoryRepository inventory,
            CatalogueClient catalogue, PaymentClient payments, NotificationPublisher notifications,
            ReservationProperties properties,
            PlatformTransactionManager transactionManager, Clock clock) {
        this.reservations = reservations;
        this.inventory = inventory;
        this.catalogue = catalogue;
        this.payments = payments;
        this.notifications = notifications;
        this.properties = properties;
        this.transaction = new TransactionTemplate(transactionManager);
        this.readOnly = new TransactionTemplate(transactionManager);
        this.readOnly.setReadOnly(true);
        this.clock = clock;
    }

    public ReservationResponse create(ReservationRequest request) {
        checkItems(request.items());
        CataloguePerformance performance = catalogue.findPerformance(request.performanceId())
                .orElseThrow(() -> new NotFoundException("Séance introuvable : " + request.performanceId()));
        Instant now = clock.instant();
        checkBookable(performance, now);

        List<ReservationLine> lines = request.items().stream()
                .map(item -> new ReservationLine(item.tier(), priceOf(performance, item.tier()), item.quantity()))
                .toList();
        int seats = lines.stream().mapToInt(ReservationLine::quantity).sum();
        Customer customer = new Customer(request.customer().firstName().trim(),
                request.customer().lastName().trim(), normalizeEmail(request.customer().email()));

        ReservationResponse created = transaction.execute(_ -> {
            inventory.ensureExists(performance.id(), now);
            int capacity = performance.venue().capacity();
            if (inventory.reserve(performance.id(), seats, capacity, now) == 0) {
                int remaining = Math.max(0, capacity - inventory.reservedSeats(performance.id()));
                throw new ConflictException(remaining == 0
                        ? "Cette séance est complète."
                        : "Il ne reste que %d place%s pour cette séance.".formatted(remaining, remaining > 1 ? "s" : ""));
            }
            Reservation reservation = reservations.save(new Reservation(uniqueReference(), performance, customer,
                    lines, now, properties.paymentHold()));
            if (!reservation.awaitsPayment()) {
                notifications.publish(NotificationType.RESERVATION_CONFIRMED, reservation);
            }
            return ReservationResponse.of(reservation, now);
        });

        if (created.status() == ReservationStatus.PENDING_PAYMENT) {
            try {
                payments.create(created.reference(), created.totalCents(), created.currency(),
                        created.customer().email(), "%s — %d place%s (%s)".formatted(created.eventTitle(),
                                created.seats(), created.seats() > 1 ? "s" : "", created.reference()));
            } catch (UpstreamUnavailableException e) {
                // Sans paiement possible, on ne garde pas les places bloquées
                transaction.executeWithoutResult(_ -> {
                    Reservation reservation = lock(created.reference());
                    reservation.expire();
                    inventory.release(reservation.getPerformanceId(), reservation.getSeats(), clock.instant());
                });
                throw new UpstreamUnavailableException(
                        "Le paiement est indisponible : aucune place n'a été réservée. Réessayez dans quelques instants.",
                        e);
            }
        }
        return created;
    }

    /**
     * Le formulaire de paiement d'une réservation en attente. Si le paiement a déjà abouti (ou si le
     * délai est passé), la réservation est d'abord mise à jour : la session renvoyée n'a alors pas de
     * clientSecret.
     */
    public PaymentSession paymentSession(String reference, String email) {
        ReservationResponse reservation = settle(reference, email);
        if (!reservation.payable()) {
            return new PaymentSession(reservation.reference(), reservation.status().name(), null,
                    reservation.totalCents(), reservation.currency(), reservation.expiresAt());
        }
        PaymentInfo payment = payments.get(reservation.reference())
                .orElseThrow(() -> new ConflictException("Aucun paiement n'est associé à cette réservation."));
        return new PaymentSession(reservation.reference(), payment.status(), payment.clientSecret(),
                payment.amountCents(), payment.currency(), reservation.expiresAt());
    }

    /** Après le retour du formulaire de paiement : confirme la réservation si le paiement a abouti. */
    public ReservationResponse settle(String reference, String email) {
        return transaction.execute(_ -> {
            Reservation reservation = owned(reservations.findForUpdateByReference(
                    ReservationReferences.normalize(reference)), reference, email);
            Instant now = clock.instant();
            settleLocked(reservation, now);
            return ReservationResponse.of(reservation, now);
        });
    }

    /**
     * Passe en revue les réservations en attente de paiement : confirme celles qui ont été payées
     * (navigateur fermé avant le retour), fait expirer les autres à l'échéance.
     */
    public void sweepPendingPayments() {
        for (String reference : reservations.findPendingReferences(Limit.of(100))) {
            try {
                transaction.executeWithoutResult(_ -> settleLocked(lock(reference), clock.instant()));
            } catch (RuntimeException e) {
                log.warn("Réservation {} : paiement non vérifié ({}), nouvel essai au prochain passage.", reference,
                        e.getMessage());
            }
        }
    }

    private void settleLocked(Reservation reservation, Instant now) {
        if (!reservation.awaitsPayment()) {
            return;
        }
        Optional<PaymentInfo> payment = payments.get(reservation.getReference());
        if (payment.map(PaymentInfo::succeeded).orElse(false)) {
            confirmPaid(reservation, now);
        } else if (reservation.isPaymentOverdue(now)) {
            // Annulé chez le prestataire avant de rendre les places : un paiement tardif ne peut plus aboutir
            Optional<PaymentInfo> cancelled = payments.cancel(reservation.getReference());
            if (cancelled.map(PaymentInfo::succeeded).orElse(false)) {
                confirmPaid(reservation, now);
            } else {
                reservation.expire();
                inventory.release(reservation.getPerformanceId(), reservation.getSeats(), now);
                notifications.publish(NotificationType.RESERVATION_EXPIRED, reservation);
            }
        }
    }

    private void confirmPaid(Reservation reservation, Instant now) {
        reservation.markPaid(now);
        notifications.publish(NotificationType.RESERVATION_CONFIRMED, reservation);
    }

    /** L'e-mail doit correspondre : sinon la réponse est la même que pour une référence inconnue. */
    public ReservationResponse get(String reference, String email) {
        return readOnly.execute(_ -> ReservationResponse.of(
                owned(reservations.findByReference(ReservationReferences.normalize(reference)), reference, email),
                clock.instant()));
    }

    /**
     * Annule et rend les places. Payée : remboursée. En attente : le paiement est abandonné, et
     * remboursé s'il a abouti au même moment. Si le prestataire ne répond pas, rien ne change (503).
     */
    public ReservationResponse cancel(String reference, String email) {
        return transaction.execute(_ -> {
            Reservation reservation = owned(reservations.findForUpdateByReference(ReservationReferences.normalize(reference)),
                    reference, email);
            Instant now = clock.instant();
            reservation.checkCancellable(now);

            boolean paid = reservation.getPaidAt() != null;
            if (reservation.awaitsPayment()) {
                paid = payments.cancel(reservation.getReference()).map(PaymentInfo::succeeded).orElse(false);
            }
            if (paid) {
                payments.refund(reservation.getReference());
            }
            reservation.cancel(now, paid);
            inventory.release(reservation.getPerformanceId(), reservation.getSeats(), now);
            notifications.publish(NotificationType.RESERVATION_CANCELLED, reservation);
            return ReservationResponse.of(reservation, now);
        });
    }

    /** Places prises par séance (0 pour une séance sans réservation), dans l'ordre demandé. */
    public List<Availability> availability(Collection<UUID> performanceIds) {
        Map<UUID, Integer> reserved = readOnly.execute(_ -> inventory.findAllById(Set.copyOf(performanceIds))
                .stream()
                .collect(Collectors.toMap(PerformanceInventory::getPerformanceId,
                        PerformanceInventory::getReservedSeats)));
        return performanceIds.stream()
                .distinct()
                .map(id -> new Availability(id, reserved.getOrDefault(id, 0)))
                .toList();
    }

    private void checkItems(List<ItemRequest> items) {
        Set<String> tiers = new HashSet<>();
        for (ItemRequest item : items) {
            if (!tiers.add(item.tier())) {
                throw new InvalidRequestException("Le tarif « %s » apparaît plusieurs fois.".formatted(item.tier()));
            }
        }
        int seats = items.stream().mapToInt(ItemRequest::quantity).sum();
        if (seats > properties.maxSeats()) {
            throw new InvalidRequestException(
                    "%d places au plus par réservation.".formatted(properties.maxSeats()));
        }
    }

    private static void checkBookable(CataloguePerformance performance, Instant now) {
        if (!performance.isEventPublished()) {
            throw new ConflictException("Cet événement n'est pas ouvert à la réservation.");
        }
        if (!performance.isScheduled()) {
            throw new ConflictException("SOLD_OUT".equals(performance.status())
                    ? "Cette séance est complète."
                    : "Cette séance est annulée.");
        }
        if (!now.isBefore(performance.startsAt())) {
            throw new ConflictException("Cette séance a déjà commencé.");
        }
    }

    private static int priceOf(CataloguePerformance performance, String tier) {
        return performance.tier(tier)
                .map(CataloguePerformance.PriceTier::priceCents)
                .orElseThrow(() -> new InvalidRequestException(
                        "Tarif inconnu pour cette séance : « %s ».".formatted(tier)));
    }

    private Reservation owned(Optional<Reservation> found, String reference, String email) {
        return found
                .filter(r -> r.getCustomerEmail().equals(normalizeEmail(email)))
                .orElseThrow(() -> new NotFoundException("Aucune réservation " + reference + " pour cet e-mail."));
    }

    private Reservation lock(String reference) {
        return reservations.findForUpdateByReference(reference)
                .orElseThrow(() -> new NotFoundException("Réservation introuvable : " + reference));
    }

    private String uniqueReference() {
        String reference = ReservationReferences.generate();
        while (reservations.existsByReference(reference)) {
            reference = ReservationReferences.generate();
        }
        return reference;
    }

    private static String normalizeEmail(String email) {
        return email == null ? "" : email.trim().toLowerCase(Locale.ROOT);
    }
}
