package fr.guichet.catalogue.event;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;

public interface EventRepository extends JpaRepository<Event, UUID>, JpaSpecificationExecutor<Event> {

    Optional<Event> findBySlug(String slug);

    boolean existsBySlug(String slug);

    /** Nombre d'événements publiés ayant au moins une séance à venir, par catégorie. */
    @Query("""
            select e.category as category, count(e) as total
            from Event e
            where e.status = fr.guichet.catalogue.event.EventStatus.PUBLISHED
              and exists (select 1 from Performance p
                          where p.event = e
                            and p.startsAt >= :from
                            and p.status <> fr.guichet.catalogue.event.PerformanceStatus.CANCELLED)
            group by e.category
            """)
    List<CategoryCount> countUpcomingByCategory(Instant from);

    interface CategoryCount {

        EventCategory getCategory();

        long getTotal();
    }
}
