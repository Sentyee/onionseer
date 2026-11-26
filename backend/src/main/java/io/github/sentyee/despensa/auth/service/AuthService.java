package io.github.sentyee.despensa.auth.service;

import io.github.sentyee.despensa.auth.api.LoginRequest;
import io.github.sentyee.despensa.auth.api.RegisterRequest;
import io.github.sentyee.despensa.auth.api.TokenPairResponse;
import io.github.sentyee.despensa.auth.domain.RefreshToken;
import io.github.sentyee.despensa.auth.repository.RefreshTokenRepository;
import io.github.sentyee.despensa.common.domain.InvalidCredentialsException;
import io.github.sentyee.despensa.common.domain.InvalidRefreshTokenException;
import io.github.sentyee.despensa.common.security.TokenService;
import io.github.sentyee.despensa.users.domain.User;
import io.github.sentyee.despensa.users.service.UsersService;
import java.time.Duration;
import java.time.Instant;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
public class AuthService {

  private final UsersService usersService;
  private final RefreshTokenRepository refreshTokenRepository;
  private final TokenService tokenService;
  private final PasswordEncoder passwordEncoder;
  private final Duration refreshTtl;

  public AuthService(
      UsersService usersService,
      RefreshTokenRepository refreshTokenRepository,
      TokenService tokenService,
      PasswordEncoder passwordEncoder,
      @Value("${security.jwt.refresh-token-days}") long refreshTokenDays) {
    this.usersService = usersService;
    this.refreshTokenRepository = refreshTokenRepository;
    this.tokenService = tokenService;
    this.passwordEncoder = passwordEncoder;
    this.refreshTtl = Duration.ofDays(refreshTokenDays);
  }

  public TokenPairResponse register(RegisterRequest request) {
    String locale = request.locale() == null ? "es" : request.locale();
    User user =
        usersService.create(request.email(), request.password(), request.displayName(), locale);
    return issueTokens(user);
  }

  public TokenPairResponse login(LoginRequest request) {
    User user =
        usersService.findByEmail(request.email()).orElseThrow(InvalidCredentialsException::new);
    if (!passwordEncoder.matches(request.password(), user.getPasswordHash())) {
      throw new InvalidCredentialsException();
    }
    return issueTokens(user);
  }

  /**
   * Rota el refresh token. Si llega un token ya revocado, interpretamos que fue reutilizado y
   * revocamos todas las sesiones activas del usuario. Esa revocación debe persistirse aunque
   * después lancemos 401: por eso noRollbackFor.
   */
  @Transactional(noRollbackFor = InvalidRefreshTokenException.class)
  public TokenPairResponse refresh(String rawToken) {
    String hash = tokenService.hashRefreshToken(rawToken);
    RefreshToken token =
        refreshTokenRepository.findByTokenHash(hash).orElseThrow(InvalidRefreshTokenException::new);

    if (token.isRevoked()) {
      refreshTokenRepository
          .findAllByUserIdAndRevokedFalse(token.getUserId())
          .forEach(RefreshToken::revoke);
      throw new InvalidRefreshTokenException();
    }
    if (token.getExpiresAt().isBefore(Instant.now())) {
      token.revoke();
      throw new InvalidRefreshTokenException();
    }

    User user = usersService.getById(token.getUserId());
    token.revoke();
    return issueTokens(user);
  }

  /** Idempotente: no revela si el token existía, pero revoca la sesión si existe. */
  public void logout(String rawToken) {
    String hash = tokenService.hashRefreshToken(rawToken);
    refreshTokenRepository.findByTokenHash(hash).ifPresent(RefreshToken::revoke);
  }

  private TokenPairResponse issueTokens(User user) {
    String accessToken = tokenService.generateAccessToken(user.getId(), user.getLocale());
    String refreshToken = tokenService.generateRefreshToken();
    refreshTokenRepository.save(
        new RefreshToken(
            user.getId(),
            tokenService.hashRefreshToken(refreshToken),
            Instant.now().plus(refreshTtl)));
    return new TokenPairResponse(accessToken, refreshToken, tokenService.accessTokenTtlSeconds());
  }
}
