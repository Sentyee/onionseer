package io.github.sentyee.despensa.households.api;

import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * PATCH parcial: los campos nulos significan "no cambiar". El nombre, si llega, debe contener al
 * menos un carácter no blanco; la zona horaria se valida en el servicio.
 */
public record UpdateHouseholdRequest(
    @Pattern(regexp = "(?s).*\\S.*") @Size(max = 100) String name,
    @Pattern(regexp = "[A-Z]{3}") String currency,
    @Size(max = 64) String timezone) {}
