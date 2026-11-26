package io.github.sentyee.despensa.users.api;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;

/**
 * PUT de reemplazo completo. {@code dietType} admite null porque todavía no están definidos los
 * valores permitidos (decisión pendiente anotada en AGENTS.md).
 */
public record DietaryProfileRequest(
    @Size(max = 32) String dietType, @NotNull List<@NotBlank @Size(max = 64) String> allergies) {}
