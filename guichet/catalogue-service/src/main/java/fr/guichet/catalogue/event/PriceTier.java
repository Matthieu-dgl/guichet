package fr.guichet.catalogue.event;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;

/** Une catégorie de prix d'une séance ("Fosse", 5900 centimes). */
@Embeddable
public record PriceTier(
        @Column(name = "label", nullable = false, length = 60) String label,
        @Column(name = "price_cents", nullable = false) int priceCents) {
}
