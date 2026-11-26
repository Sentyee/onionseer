package io.github.sentyee.despensa.common.security;

import java.util.UUID;

/**
 * Contrato de seguridad compartido. La implementación vive en el módulo auth; el filtro HTTP solo
 * conoce esta interfaz.
 */
public interface TokenService {

  String generateAccessToken(UUID userId, String locale);

  AccessTokenClaims parseAccessToken(String token);

  String generateRefreshToken();

  String hashRefreshToken(String refreshToken);

  long accessTokenTtlSeconds();
}
