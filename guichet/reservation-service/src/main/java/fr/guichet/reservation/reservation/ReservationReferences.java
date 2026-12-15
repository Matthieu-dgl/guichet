package fr.guichet.reservation.reservation;

import java.security.SecureRandom;
import java.util.Locale;

/**
 * Références lisibles et difficiles à deviner ("K7QM-3XPA") : 32 caractères sans 0/O ni 1/I,
 * 8 tirages, soit 2^40 combinaisons. Avec l'e-mail, elles suffisent à retrouver une réservation.
 */
public final class ReservationReferences {

    private static final char[] ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789".toCharArray();
    private static final SecureRandom RANDOM = new SecureRandom();

    private ReservationReferences() {
    }

    public static String generate() {
        StringBuilder reference = new StringBuilder(9);
        for (int i = 0; i < 8; i++) {
            if (i == 4) {
                reference.append('-');
            }
            reference.append(ALPHABET[RANDOM.nextInt(ALPHABET.length)]);
        }
        return reference.toString();
    }

    /** Tolère la saisie "k7qm3xpa" ou "k7qm 3xpa" pour "K7QM-3XPA". */
    public static String normalize(String reference) {
        String compact = reference.toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]", "");
        return compact.length() == 8 ? compact.substring(0, 4) + "-" + compact.substring(4) : compact;
    }
}
