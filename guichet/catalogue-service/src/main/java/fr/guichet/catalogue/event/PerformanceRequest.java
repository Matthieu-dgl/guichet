package fr.guichet.catalogue.event;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Future;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;

/** Ajout d'une séance à un événement. */
public record PerformanceRequest(
        @NotNull UUID venueId,
        @NotNull @Future Instant startsAt,
        @NotEmpty @Size(max = 10) List<@Valid @NotNull PriceTierRequest> priceTiers) {

    public record PriceTierRequest(
            @NotBlank @Size(max = 60) String label,
            @NotNull @PositiveOrZero @Max(1_000_000) Integer priceCents) {
    }
}
