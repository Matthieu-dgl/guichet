package fr.guichet.payment.payment;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

/** Demande de paiement pour une réservation (appelée par le service réservation, jamais par le navigateur). */
public record PaymentRequest(
        @NotBlank @Size(max = 9) String reservationReference,
        @NotNull @Positive @Max(10_000_000) Integer amountCents,
        @NotBlank @Pattern(regexp = "[A-Z]{3}", message = "code ISO 4217 en majuscules") String currency,
        @NotBlank @Email @Size(max = 254) String customerEmail,
        @NotBlank @Size(max = 255) String description) {
}
