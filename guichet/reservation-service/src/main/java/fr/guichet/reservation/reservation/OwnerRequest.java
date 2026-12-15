package fr.guichet.reservation.reservation;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** L'e-mail de la réservation prouve que le demandeur en est le titulaire (annulation, paiement). */
public record OwnerRequest(
        @NotBlank(message = "e-mail obligatoire") @Size(max = 254) String email) {
}
