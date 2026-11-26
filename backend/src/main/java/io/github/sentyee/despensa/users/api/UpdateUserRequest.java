package io.github.sentyee.despensa.users.api;

import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * PATCH parcial: los campos nulos significan "no cambiar". Por eso no llevan @NotBlank; la
 * restricción solo se aplica si el cliente envía el campo.
 */
public record UpdateUserRequest(
    @Size(min = 1, max = 100) String displayName, @Pattern(regexp = "es|en") String locale) {}
