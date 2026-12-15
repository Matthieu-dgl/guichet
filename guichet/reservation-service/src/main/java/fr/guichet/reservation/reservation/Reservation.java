package fr.guichet.reservation.reservation;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import fr.guichet.reservation.catalogue.CataloguePerformance;
import fr.guichet.reservation.common.ConflictException;

import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OrderColumn;
import jakarta.persistence.Table;

/**
 * Des places réservées pour une séance. Les informations de la séance sont copiées à la création :
 * la réservation reste lisible même si le catalogue change ensuite.
 */
@Entity
@Table(name = "reservation")
public class Reservation {

    @Id
    private UUID id;

    @Column(nullable = false, unique = true, length = 9)
    private String reference;

    @Column(name = "performance_id", nullable = false)
    private UUID performanceId;

    @Column(name = "event_slug", nullable = false, length = 160)
    private String eventSlug;

    @Column(name = "event_title", nullable = false, length = 150)
    private String eventTitle;

    @Column(name = "venue_name", nullable = false, length = 150)
    private String venueName;

    @Column(name = "venue_address", nullable = false)
    private String venueAddress;

    @Column(name = "venue_city", nullable = false, length = 100)
    private String venueCity;

    @Column(name = "starts_at", nullable = false)
    private Instant startsAt;

    @Column(name = "customer_first_name", nullable = false, length = 80)
    private String customerFirstName;

    @Column(name = "customer_last_name", nullable = false, length = 80)
    private String customerLastName;

    /** Toujours en minuscules : sert à retrouver la réservation avec sa référence. */
    @Column(name = "customer_email", nullable = false, length = 254)
    private String customerEmail;

    @Column(nullable = false)
    private int seats;

    @Column(name = "total_cents", nullable = false)
    private int totalCents;

    @Column(nullable = false, length = 3)
    private String currency;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private ReservationStatus status;

    @ElementCollection
    @CollectionTable(name = "reservation_line", joinColumns = @JoinColumn(name = "reservation_id"))
    @OrderColumn(name = "sort_order")
    private List<ReservationLine> lines = new ArrayList<>();

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "cancelled_at")
    private Instant cancelledAt;

    /** Fin du blocage des places tant que le paiement n'est pas fait. */
    @Column(name = "expires_at")
    private Instant expiresAt;

    @Column(name = "paid_at")
    private Instant paidAt;

    @Column(nullable = false)
    private boolean refunded;

    protected Reservation() {
    }

    /** Payante : en attente de paiement pendant paymentHold (au plus jusqu'au début). Gratuite : confirmée. */
    Reservation(String reference, CataloguePerformance performance, Customer customer, List<ReservationLine> lines,
            Instant now, Duration paymentHold) {
        this.id = UUID.randomUUID();
        this.reference = reference;
        this.performanceId = performance.id();
        this.eventSlug = performance.event().slug();
        this.eventTitle = performance.event().title();
        this.venueName = performance.venue().name();
        this.venueAddress = "%s, %s %s".formatted(performance.venue().address(), performance.venue().postalCode(),
                performance.venue().city());
        this.venueCity = performance.venue().city();
        this.startsAt = performance.startsAt();
        this.customerFirstName = customer.firstName();
        this.customerLastName = customer.lastName();
        this.customerEmail = customer.email();
        this.lines = new ArrayList<>(lines);
        this.seats = lines.stream().mapToInt(ReservationLine::quantity).sum();
        this.totalCents = lines.stream().mapToInt(ReservationLine::subtotalCents).sum();
        this.currency = performance.currency();
        this.createdAt = now;
        if (totalCents > 0) {
            this.status = ReservationStatus.PENDING_PAYMENT;
            Instant holdEnd = now.plus(paymentHold);
            this.expiresAt = holdEnd.isBefore(startsAt) ? holdEnd : startsAt;
        } else {
            this.status = ReservationStatus.CONFIRMED;
        }
    }

    public boolean awaitsPayment() {
        return status == ReservationStatus.PENDING_PAYMENT;
    }

    /** Le client peut encore payer : en attente, et ni le délai ni la séance ne sont dépassés. */
    public boolean isPayable(Instant now) {
        return awaitsPayment() && now.isBefore(expiresAt) && now.isBefore(startsAt);
    }

    public boolean isPaymentOverdue(Instant now) {
        return awaitsPayment() && !now.isBefore(expiresAt);
    }

    /** Annulable (et remboursable si payée) tant que la séance n'a pas commencé. */
    public boolean isCancellable(Instant now) {
        return (status == ReservationStatus.CONFIRMED || awaitsPayment()) && now.isBefore(startsAt);
    }

    void checkCancellable(Instant now) {
        switch (status) {
            case CANCELLED -> throw new ConflictException("Cette réservation est déjà annulée.");
            case EXPIRED -> throw new ConflictException("Cette réservation a expiré faute de paiement.");
            default -> {
            }
        }
        if (!now.isBefore(startsAt)) {
            throw new ConflictException("La séance a commencé : la réservation ne peut plus être annulée.");
        }
    }

    void cancel(Instant now, boolean refunded) {
        checkCancellable(now);
        this.status = ReservationStatus.CANCELLED;
        this.cancelledAt = now;
        this.refunded = refunded;
    }

    void markPaid(Instant now) {
        if (!awaitsPayment()) {
            throw new IllegalStateException("Réservation " + reference + " : pas en attente de paiement (" + status + ")");
        }
        status = ReservationStatus.CONFIRMED;
        paidAt = now;
    }

    void expire() {
        if (!awaitsPayment()) {
            throw new IllegalStateException("Réservation " + reference + " : pas en attente de paiement (" + status + ")");
        }
        status = ReservationStatus.EXPIRED;
    }

    public UUID getId() {
        return id;
    }

    public String getReference() {
        return reference;
    }

    public UUID getPerformanceId() {
        return performanceId;
    }

    public String getEventSlug() {
        return eventSlug;
    }

    public String getEventTitle() {
        return eventTitle;
    }

    public String getVenueName() {
        return venueName;
    }

    public String getVenueAddress() {
        return venueAddress;
    }

    public String getVenueCity() {
        return venueCity;
    }

    public Instant getStartsAt() {
        return startsAt;
    }

    public String getCustomerFirstName() {
        return customerFirstName;
    }

    public String getCustomerLastName() {
        return customerLastName;
    }

    public String getCustomerEmail() {
        return customerEmail;
    }

    public int getSeats() {
        return seats;
    }

    public int getTotalCents() {
        return totalCents;
    }

    public String getCurrency() {
        return currency;
    }

    public ReservationStatus getStatus() {
        return status;
    }

    public List<ReservationLine> getLines() {
        return lines;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getCancelledAt() {
        return cancelledAt;
    }

    public Instant getExpiresAt() {
        return expiresAt;
    }

    public Instant getPaidAt() {
        return paidAt;
    }

    public boolean isRefunded() {
        return refunded;
    }

    /** Coordonnées déjà nettoyées (espaces, casse de l'e-mail). */
    record Customer(String firstName, String lastName, String email) {
    }
}
