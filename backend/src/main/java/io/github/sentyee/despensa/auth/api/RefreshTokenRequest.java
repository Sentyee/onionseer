package io.github.sentyee.despensa.auth.api;

import jakarta.validation.constraints.NotBlank;

/** Cuerpo compartido por {@code /auth/refresh} y {@code /auth/logout}. */
public record RefreshTokenRequest(@NotBlank String refreshToken) {}
