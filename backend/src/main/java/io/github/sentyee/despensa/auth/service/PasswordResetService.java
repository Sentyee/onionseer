package io.github.sentyee.despensa.auth.service;

import io.github.sentyee.despensa.auth.client.PasswordResetSender;
import io.github.sentyee.despensa.auth.domain.PasswordResetToken;
import io.github.sentyee.despensa.auth.domain.RefreshToken;
import io.github.sentyee.despensa.auth.repository.PasswordResetTokenRepository;
import io.github.sentyee.despensa.auth.repository.RefreshTokenRepository;
import io.github.sentyee.despensa.common.domain.InvalidPasswordResetException;
import io.github.sentyee.despensa.users.domain.User;
import io.github.sentyee.despensa.users.service.UsersService;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Recuperación de contraseña: crea tokens aleatorios de un solo uso de los que solo guarda el hash
 * SHA-256, envía el enlace por {@link PasswordResetSender} y al restablecer consume el token,
 * cambia la contraseña y revoca las sesiones y tokens anteriores. Nunca revela si una cuenta
 * existe.
 */
@Service
@Transactional
public class PasswordResetService {

  private static final Logger log = LoggerFactory.getLogger(PasswordResetService.class);
  private static final SecureRandom RANDOM = new SecureRandom();
  private static final String RESET_SCHEME = "onionseer://reset-password?token=";

  private final UsersService usersService;
  private final PasswordResetTokenRepository tokenRepository;
  private final RefreshTokenRepository refreshTokenRepository;
  private final PasswordResetSender sender;
  private final Duration ttl;

  public PasswordResetService(
      UsersService usersService,
      PasswordResetTokenRepository tokenRepository,
      RefreshTokenRepository refreshTokenRepository,
      PasswordResetSender sender,
      @Value("${password-reset.ttl-minutes:30}") long ttlMinutes) {
    this.usersService = usersService;
    this.tokenRepository = tokenRepository;
    this.refreshTokenRepository = refreshTokenRepository;
    this.sender = sender;
    this.ttl = Duration.ofMinutes(ttlMinutes);
  }

  /**
   * Si el correo pertenece a una cuenta, invalida los tokens anteriores, crea uno nuevo y envía el
   * enlace. Un fallo del envío se registra sin propagarse para no revelar la existencia de la
   * cuenta ni romper el 202 genérico.
   */
  public void requestReset(String email) {
    Optional<User> maybeUser = usersService.findByEmail(email);
    if (maybeUser.isEmpty()) {
      return;
    }
    User user = maybeUser.get();
    Instant now = Instant.now();
    tokenRepository
        .findAllByUserIdAndUsedAtIsNull(user.getId())
        .forEach(token -> token.markUsed(now));

    String rawToken = generateToken();
    tokenRepository.save(
        new PasswordResetToken(user.getId(), hashToken(rawToken), now.plus(ttl), now));

    String resetLink = RESET_SCHEME + rawToken;
    try {
      sender.send(user.getEmail(), resetLink, user.getLocale());
    } catch (RuntimeException exception) {
      log.error(
          "No se pudo enviar el correo de recuperación de contraseña del usuario {}",
          user.getId(),
          exception);
    }
  }

  /**
   * Consume el token de forma transaccional (bloqueo pesimista), actualiza la contraseña con BCrypt
   * y revoca todos los refresh tokens activos y el resto de tokens de recuperación del usuario.
   */
  @Transactional
  public void resetPassword(String rawToken, String newPassword) {
    Instant now = Instant.now();
    PasswordResetToken token =
        tokenRepository
            .findByTokenHashForUpdate(hashToken(rawToken))
            .orElseThrow(InvalidPasswordResetException::new);
    if (!token.isUsableAt(now)) {
      throw new InvalidPasswordResetException();
    }

    tokenRepository
        .findAllByUserIdAndUsedAtIsNull(token.getUserId())
        .forEach(previous -> previous.markUsed(now));
    token.markUsed(now);

    usersService.updatePassword(token.getUserId(), newPassword);
    refreshTokenRepository
        .findAllByUserIdAndRevokedFalse(token.getUserId())
        .forEach(RefreshToken::revoke);
  }

  static String generateToken() {
    byte[] bytes = new byte[32];
    RANDOM.nextBytes(bytes);
    return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
  }

  static String hashToken(String rawToken) {
    try {
      byte[] hash =
          MessageDigest.getInstance("SHA-256").digest(rawToken.getBytes(StandardCharsets.UTF_8));
      return HexFormat.of().formatHex(hash);
    } catch (NoSuchAlgorithmException exception) {
      throw new IllegalStateException("SHA-256 no disponible en esta JVM", exception);
    }
  }
}
