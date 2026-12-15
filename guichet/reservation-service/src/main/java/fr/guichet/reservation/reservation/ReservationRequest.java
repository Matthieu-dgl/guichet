package fr.guichet.reservation.reservation;

import java.util.List;
import java.util.UUID;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Demande de réservation : la séance, le client, et le nombre de places par tarif. */
public record ReservationRequest(
        @NotNull(message = "séance obligatoire") UUID performanceId,
        @NotNull(message = "coordonnées obligatoires") @Valid CustomerRequest customer,
        @NotEmpty(message = "choisissez au moins une place") @Size(max = 10, message = "10 tarifs au plus")
        List<@Valid @NotNull ItemRequest> items) {

    public record CustomerRequest(
            @NotBlank(message = "prénom obligatoire") @Size(max = 80, message = "80 caractères au plus")
            String firstName,
            @NotBlank(message = "nom obligatoire") @Size(max = 80, message = "80 caractères au plus")
            String lastName,
            @NotBlank(message = "e-mail obligatoire") @Email(message = "adresse e-mail invalide")
            @Size(max = 254, message = "254 caractères au plus")
            String email) {
    }

    /** Places d'un tarif, désigné par son libellé dans le catalogue ("Fosse"). */
    public record ItemRequest(
            @NotBlank(message = "tarif obligatoire") @Size(max = 60) String tier,
            @NotNull(message = "quantité obligatoire") @Min(value = 1, message = "au moins 1 place")
            @Max(value = 10, message = "10 places au plus") Integer quantity) {
    }
}
