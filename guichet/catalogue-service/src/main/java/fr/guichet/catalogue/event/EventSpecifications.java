package fr.guichet.catalogue.event;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.Expression;
import jakarta.persistence.criteria.Path;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;
import jakarta.persistence.criteria.Subquery;

import org.springframework.data.jpa.domain.Specification;

/** Requête du catalogue public, construite selon les critères fournis. */
final class EventSpecifications {

    private EventSpecifications() {
    }

    static Specification<Event> catalogue(EventSearch search, Instant now) {
        Instant from = search.fromInstant(now);
        Instant to = search.toInstantExclusive();

        return (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();
            predicates.add(cb.equal(root.get("status"), EventStatus.PUBLISHED));

            if (search.featured() != null) {
                predicates.add(cb.equal(root.get("featured"), search.featured()));
            }
            if (search.category() != null) {
                predicates.add(cb.equal(root.get("category"), search.category()));
            }
            if (search.query() != null) {
                String pattern = "%" + escapeLike(EventSearch.normalize(search.query())) + "%";
                predicates.add(cb.or(
                        cb.like(unaccentLower(cb, root.get("title")), pattern, '\\'),
                        cb.like(unaccentLower(cb, cb.coalesce(root.get("subtitle"), "")), pattern, '\\')));
            }

            // Au moins une séance dans la fenêtre (et dans la ville demandée)
            Subquery<Integer> matching = query.subquery(Integer.class);
            Root<Performance> performance = matching.from(Performance.class);
            List<Predicate> performanceFilters = new ArrayList<>();
            performanceFilters.add(cb.equal(performance.get("event"), root));
            performanceFilters.add(cb.greaterThanOrEqualTo(performance.get("startsAt"), from));
            performanceFilters.add(cb.notEqual(performance.get("status"), PerformanceStatus.CANCELLED));
            if (to != null) {
                performanceFilters.add(cb.lessThan(performance.get("startsAt"), to));
            }
            if (search.city() != null) {
                performanceFilters.add(cb.equal(
                        unaccentLower(cb, performance.get("venue").get("city")),
                        EventSearch.normalize(search.city())));
            }
            matching.select(cb.literal(1)).where(performanceFilters.toArray(Predicate[]::new));
            predicates.add(cb.exists(matching));

            // Tri par prochaine date (pas pour la requête de comptage)
            if (!Long.class.equals(query.getResultType()) && !long.class.equals(query.getResultType())) {
                Subquery<Instant> nextDate = query.subquery(Instant.class);
                Root<Performance> next = nextDate.from(Performance.class);
                Path<Instant> startsAt = next.get("startsAt");
                nextDate.select(cb.least(startsAt)).where(
                        cb.equal(next.get("event"), root),
                        cb.greaterThanOrEqualTo(startsAt, from),
                        cb.notEqual(next.get("status"), PerformanceStatus.CANCELLED));
                query.orderBy(cb.asc(nextDate), cb.asc(root.get("title")));
            }

            return cb.and(predicates.toArray(Predicate[]::new));
        };
    }

    private static Expression<String> unaccentLower(CriteriaBuilder cb, Expression<String> expression) {
        return cb.function("unaccent", String.class, cb.lower(expression));
    }

    private static String escapeLike(String text) {
        return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }
}
