package fr.guichet.catalogue;

import fr.guichet.catalogue.common.Slugs;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class SlugsTests {

    @Test
    void removesAccentsAndPunctuation() {
        assertThat(Slugs.of("Lumières d'Hiver — 2 jours !")).isEqualTo("lumieres-d-hiver-2-jours");
    }

    @Test
    void neverReturnsAnEmptySlug() {
        assertThat(Slugs.of("¡¿?!")).isEqualTo("evenement");
    }
}
