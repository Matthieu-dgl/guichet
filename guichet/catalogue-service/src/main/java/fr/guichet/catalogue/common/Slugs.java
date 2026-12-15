package fr.guichet.catalogue.common;

import java.text.Normalizer;
import java.util.Locale;

/** Génère des identifiants d'URL lisibles : "Lumières d'Hiver" -> "lumieres-d-hiver". */
public final class Slugs {

    private static final int MAX_LENGTH = 150;

    private Slugs() {
    }

    public static String of(String text) {
        String ascii = Normalizer.normalize(text, Normalizer.Form.NFD).replaceAll("\\p{M}", "");
        String slug = ascii.toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9]+", "-")
                .replaceAll("(^-+)|(-+$)", "");
        if (slug.length() > MAX_LENGTH) {
            slug = slug.substring(0, MAX_LENGTH).replaceAll("-+$", "");
        }
        return slug.isEmpty() ? "evenement" : slug;
    }
}
