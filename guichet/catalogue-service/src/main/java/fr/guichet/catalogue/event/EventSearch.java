package fr.guichet.catalogue.event;

import java.text.Normalizer;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Locale;

/**
 * Critères de recherche du catalogue public. Les dates sont des jours calendaires à Paris,
 * bornes incluses ; sans date de début, seules les séances à venir comptent.
 */
public record EventSearch(EventCategory category, String city, String query, LocalDate from, LocalDate to,
        Boolean featured) {

    public static final ZoneId CATALOGUE_ZONE = ZoneId.of("Europe/Paris");

    public EventSearch {
        city = blankToNull(city);
        query = blankToNull(query);
    }

    /** Début de la fenêtre : jamais dans le passé. */
    public Instant fromInstant(Instant now) {
        if (from == null) {
            return now;
        }
        Instant start = from.atStartOfDay(CATALOGUE_ZONE).toInstant();
        return start.isAfter(now) ? start : now;
    }

    /** Fin exclusive de la fenêtre (lendemain de la date de fin à minuit), ou null. */
    public Instant toInstantExclusive() {
        return to == null ? null : to.plusDays(1).atStartOfDay(CATALOGUE_ZONE).toInstant();
    }

    /** Minuscules sans accents, pour comparer "Theatre" et "Théâtre". */
    static String normalize(String text) {
        return Normalizer.normalize(text, Normalizer.Form.NFD).replaceAll("\\p{M}", "")
                .toLowerCase(Locale.ROOT).trim();
    }

    boolean matchesCity(String venueCity) {
        return city == null || normalize(venueCity).equals(normalize(city));
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
