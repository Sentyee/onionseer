package io.github.sentyee.despensa.households.api;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * Alta de hogar. {@code currency} (ISO 4217, 3 mayúsculas) y {@code timezone} (IANA) son
 * opcionales: si no llegan se aplican EUR y Europe/Madrid. La zona se valida en el servicio porque
 * no basta con una expresión regular.
 */
public record CreateHouseholdRequest(
    @NotBlank @Size(max = 100) String name,
    @Pattern(regexp = "[A-Z]{3}") String currency,
    @Size(max = 64) String timezone) {}
