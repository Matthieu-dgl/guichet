package fr.guichet.reservation.reservation;

import java.time.Instant;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface PerformanceInventoryRepository extends JpaRepository<PerformanceInventory, UUID> {

    @Modifying
    @Query(value = """
            insert into performance_inventory (performance_id, reserved_seats, updated_at)
            values (:performanceId, 0, :now)
            on conflict (performance_id) do nothing
            """, nativeQuery = true)
    void ensureExists(UUID performanceId, Instant now);

    /**
     * Prend des places si la capacité le permet : 1 si c'est fait, 0 sinon. PostgreSQL verrouille la
     * ligne et réévalue la condition après une mise à jour concurrente : pas de survente.
     */
    @Modifying
    @Query(value = """
            update performance_inventory
            set reserved_seats = reserved_seats + :seats, updated_at = :now
            where performance_id = :performanceId and reserved_seats + :seats <= :capacity
            """, nativeQuery = true)
    int reserve(UUID performanceId, int seats, int capacity, Instant now);

    @Modifying
    @Query(value = """
            update performance_inventory
            set reserved_seats = greatest(reserved_seats - :seats, 0), updated_at = :now
            where performance_id = :performanceId
            """, nativeQuery = true)
    int release(UUID performanceId, int seats, Instant now);

    @Query(value = "select reserved_seats from performance_inventory where performance_id = :performanceId",
            nativeQuery = true)
    Integer reservedSeats(UUID performanceId);
}
