package fr.guichet.catalogue.event;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;

/** Création / modification d'un événement. Sans statut, l'événement est créé en brouillon. */
public record EventRequest(
        @NotBlank @Size(max = 150) String title,
        @Size(max = 200) String subtitle,
        @NotBlank @Size(max = 5000) String description,
        @NotNull EventCategory category,
        EventStatus status,
        @Positive @Max(1440) Integer durationMinutes,
        @PositiveOrZero @Max(21) Integer minAge,
        @Size(max = 500) @Pattern(regexp = "https?://\\S+", message = "doit être une URL http(s)") String imageUrl,
        Boolean featured) {

    public EventStatus statusOrDefault() {
        return status == null ? EventStatus.DRAFT : status;
    }

    /** Absent du JSON = non mis en avant. */
    public boolean isFeatured() {
        return Boolean.TRUE.equals(featured);
    }
}
