package io.github.sentyee.despensa.auth.api;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * @param password BCrypt solo considera los primeros 72 bytes, por eso se limita la longitud. El
 *     servicio debe normalizar el email a minúsculas antes de guardarlo.
 */
public record RegisterRequest(
    @NotBlank @Email @Size(max = 255) String email,
    @NotBlank @Size(min = 8, max = 72) String password,
    @NotBlank @Size(max = 100) String displayName,
    @Pattern(regexp = "es|en") String locale) {}
