package io.github.sentyee.despensa.auth.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.github.sentyee.despensa.common.security.AccessTokenClaims;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class JwtTokenServiceTest {

  private static final String SECRET = "test-only-secret-0123456789abcdef0123456789abcdef";

  private final JwtTokenService service = new JwtTokenService(SECRET, 15);

  @Test
  void generatesAndParsesAccessToken() {
    UUID userId = UUID.randomUUID();

    AccessTokenClaims claims = service.parseAccessToken(service.generateAccessToken(userId, "es"));

    assertThat(claims.userId()).isEqualTo(userId);
    assertThat(claims.locale()).isEqualTo("es");
  }

  @Test
  void rejectsTamperedToken() {
    String token = service.generateAccessToken(UUID.randomUUID(), "es");
    String tampered = token.substring(0, token.length() - 2) + "xx";

    assertThatThrownBy(() -> service.parseAccessToken(tampered))
        .isInstanceOf(RuntimeException.class);
  }

  @Test
  void refreshTokenIsOnlyStoredAsHash() {
    String refreshToken = service.generateRefreshToken();

    String hash = service.hashRefreshToken(refreshToken);

    assertThat(hash).hasSize(64).isNotEqualTo(refreshToken);
  }
}
