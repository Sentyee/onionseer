package io.github.sentyee.despensa.auth.service;

import io.github.sentyee.despensa.common.security.AccessTokenClaims;
import io.github.sentyee.despensa.common.security.TokenService;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;
import java.util.HexFormat;
import java.util.UUID;
import javax.crypto.SecretKey;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

/**
 * Access tokens JWT firmados con HS256; refresh tokens opacos aleatorios de los que solo se guarda
 * el hash SHA-256.
 */
@Service
public class JwtTokenService implements TokenService {

  private static final SecureRandom RANDOM = new SecureRandom();

  private final SecretKey key;
  private final long accessTokenSeconds;

  public JwtTokenService(
      @Value("${security.jwt.secret}") String secret,
      @Value("${security.jwt.access-token-minutes}") long accessTokenMinutes) {
    this.key = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
    this.accessTokenSeconds = accessTokenMinutes * 60;
  }

  @Override
  public String generateAccessToken(UUID userId, String locale) {
    Instant now = Instant.now();
    return Jwts.builder()
        .subject(userId.toString())
        .claim("locale", locale)
        .issuedAt(Date.from(now))
        .expiration(Date.from(now.plusSeconds(accessTokenSeconds)))
        .signWith(key)
        .compact();
  }

  @Override
  public AccessTokenClaims parseAccessToken(String token) {
    Claims claims = Jwts.parser().verifyWith(key).build().parseSignedClaims(token).getPayload();
    return new AccessTokenClaims(
        UUID.fromString(claims.getSubject()), claims.get("locale", String.class));
  }

  @Override
  public String generateRefreshToken() {
    byte[] bytes = new byte[32];
    RANDOM.nextBytes(bytes);
    return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
  }

  @Override
  public long accessTokenTtlSeconds() {
    return accessTokenSeconds;
  }

  @Override
  public String hashRefreshToken(String refreshToken) {
    try {
      byte[] hash =
          MessageDigest.getInstance("SHA-256")
              .digest(refreshToken.getBytes(StandardCharsets.UTF_8));
      return HexFormat.of().formatHex(hash);
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException("SHA-256 no disponible en esta JVM", e);
    }
  }
}
