package fr.guichet.reservation;

import fr.guichet.reservation.reservation.ReservationReferences;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class ReferenceTests {

    @Test
    void acceptsReferencesTypedWithoutDashOrInLowerCase() {
        assertThat(ReservationReferences.normalize("k7qm3xpa")).isEqualTo("K7QM-3XPA");
        assertThat(ReservationReferences.normalize(" K7QM 3XPA ")).isEqualTo("K7QM-3XPA");
        assertThat(ReservationReferences.normalize("K7QM-3XPA")).isEqualTo("K7QM-3XPA");
    }

    @Test
    void generatesReadableReferences() {
        assertThat(ReservationReferences.generate()).matches("[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}");
    }
}
