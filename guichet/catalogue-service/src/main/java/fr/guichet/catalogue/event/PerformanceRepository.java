package fr.guichet.catalogue.event;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface PerformanceRepository extends JpaRepository<Performance, UUID> {

    boolean existsByVenueId(UUID venueId);

    /** Villes où un événement publié a une séance à venir. */
    @Query("""
            select distinct v.city
            from Performance p join p.venue v join p.event e
            where e.status = fr.guichet.catalogue.event.EventStatus.PUBLISHED
              and p.startsAt >= :from
              and p.status <> fr.guichet.catalogue.event.PerformanceStatus.CANCELLED
            order by v.city
            """)
    List<String> findUpcomingCities(Instant from);
}
