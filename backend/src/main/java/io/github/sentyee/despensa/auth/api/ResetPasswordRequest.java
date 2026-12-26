package io.github.sentyee.despensa.auth.api;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * @param newPassword BCrypt solo considera los primeros 72 bytes, igual que en el registro.
 */
public record ResetPasswordRequest(
    @NotBlank String token, @NotBlank @Size(min = 8, max = 72) String newPassword) {}
