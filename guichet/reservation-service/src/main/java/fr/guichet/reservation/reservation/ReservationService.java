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
import fr.guichet.reservation.reservation.Reservation.Customer;
import fr.guichet.reservation.reservation.ReservationRequest.ItemRequest;
import fr.guichet.reservation.reservation.ReservationViews.Availability;
import fr.guichet.reservation.reservation.ReservationViews.ReservationResponse;

import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Réserve des places en s'appuyant sur le catalogue, qui fait foi pour les tarifs, la date et la
 * capacité du lieu. L'appel au catalogue a lieu hors transaction : la base n'est verrouillée que le
 * temps de prendre les places et d'enregistrer la réservation.
 */
@Service
public class ReservationService {

    private final ReservationRepository reservations;
    private final PerformanceInventoryRepository inventory;
    private final CatalogueClient catalogue;
    private final ReservationProperties properties;
    private final TransactionTemplate transaction;
    private final TransactionTemplate readOnly;
    private final Clock clock;

    ReservationService(ReservationRepository reservations, PerformanceInventoryRepository inventory,
            CatalogueClient catalogue, ReservationProperties properties,
            PlatformTransactionManager transactionManager, Clock clock) {
        this.reservations = reservations;
        this.inventory = inventory;
        this.catalogue = catalogue;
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

        return transaction.execute(_ -> {
            inventory.ensureExists(performance.id(), now);
            int capacity = performance.venue().capacity();
            if (inventory.reserve(performance.id(), seats, capacity, now) == 0) {
                int remaining = Math.max(0, capacity - inventory.reservedSeats(performance.id()));
                throw new ConflictException(remaining == 0
                        ? "Cette séance est complète."
                        : "Il ne reste que %d place%s pour cette séance.".formatted(remaining, remaining > 1 ? "s" : ""));
            }
            Reservation reservation = new Reservation(uniqueReference(), performance, customer, lines, now);
            return ReservationResponse.of(reservations.save(reservation), now);
        });
    }

    /** L'e-mail doit correspondre : sinon la réponse est la même que pour une référence inconnue. */
    public ReservationResponse get(String reference, String email) {
        return readOnly.execute(_ -> ReservationResponse.of(
                owned(reservations.findByReference(ReservationReferences.normalize(reference)), reference, email),
                clock.instant()));
    }

    public ReservationResponse cancel(String reference, String email) {
        return transaction.execute(_ -> {
            Reservation reservation = owned(reservations.findForUpdateByReference(ReservationReferences.normalize(reference)),
                    reference, email);
            Instant now = clock.instant();
            reservation.cancel(now);
            inventory.release(reservation.getPerformanceId(), reservation.getSeats(), now);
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
