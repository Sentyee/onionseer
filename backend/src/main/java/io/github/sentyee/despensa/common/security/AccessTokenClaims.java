package io.github.sentyee.despensa.common.security;

import java.util.UUID;

/** Datos mínimos que viajan en el access token y que necesita la capa HTTP. */
public record AccessTokenClaims(UUID userId, String locale) {}
