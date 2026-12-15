package fr.guichet.reservation.reservation;

import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** Nombre de places déjà réservées pour une séance (lecture seule : modifié par requêtes atomiques). */
@Entity
@Table(name = "performance_inventory")
public class PerformanceInventory {

    @Id
    @Column(name = "performance_id")
    private UUID performanceId;

    @Column(name = "reserved_seats", nullable = false)
    private int reservedSeats;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected PerformanceInventory() {
    }

    public UUID getPerformanceId() {
        return performanceId;
    }

    public int getReservedSeats() {
        return reservedSeats;
    }
}
