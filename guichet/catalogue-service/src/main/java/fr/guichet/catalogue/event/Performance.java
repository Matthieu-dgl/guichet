package fr.guichet.catalogue.event;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.OptionalInt;
import java.util.UUID;

import fr.guichet.catalogue.venue.Venue;

import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OrderColumn;
import jakarta.persistence.Table;

import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

/** Une séance : un événement joué dans un lieu, à une date, avec sa grille tarifaire. */
@Entity
@Table(name = "performance")
public class Performance {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "event_id", nullable = false)
    private Event event;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "venue_id", nullable = false)
    private Venue venue;

    @Column(name = "starts_at", nullable = false)
    private Instant startsAt;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private PerformanceStatus status;

    @ElementCollection
    @CollectionTable(name = "price_tier", joinColumns = @JoinColumn(name = "performance_id"))
    @OrderColumn(name = "sort_order")
    private List<PriceTier> priceTiers = new ArrayList<>();

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected Performance() {
    }

    public Performance(Event event, Venue venue, Instant startsAt, List<PriceTier> priceTiers) {
        this.event = event;
        this.venue = venue;
        this.startsAt = startsAt;
        this.status = PerformanceStatus.SCHEDULED;
        this.priceTiers = new ArrayList<>(priceTiers);
    }

    public OptionalInt minPriceCents() {
        return priceTiers.stream().mapToInt(PriceTier::priceCents).min();
    }

    public UUID getId() {
        return id;
    }

    public Event getEvent() {
        return event;
    }

    public Venue getVenue() {
        return venue;
    }

    public Instant getStartsAt() {
        return startsAt;
    }

    public PerformanceStatus getStatus() {
        return status;
    }

    public List<PriceTier> getPriceTiers() {
        return priceTiers;
    }
}
