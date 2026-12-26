package io.github.sentyee.despensa.auth.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.github.sentyee.despensa.auth.client.PasswordResetSender;
import io.github.sentyee.despensa.auth.domain.PasswordResetToken;
import io.github.sentyee.despensa.auth.repository.PasswordResetTokenRepository;
import io.github.sentyee.despensa.support.IntegrationTestSupport;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

class PasswordResetIntegrationTest extends IntegrationTestSupport {

  private static final String LINK_PREFIX = "onionseer://reset-password?token=";

  @MockitoBean private PasswordResetSender sender;
  @Autowired private PasswordResetTokenRepository tokenRepository;

  @Test
  void forgotReturnsGeneric202WithoutRevealingAccountExistence() throws Exception {
    String unknown = "nadie-" + UUID.randomUUID() + "@example.com";
    mockMvc
        .perform(
            post("/api/v1/auth/password/forgot")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("email", unknown))))
        .andExpect(status().isAccepted())
        .andExpect(content().string(""));

    verifyNoInteractions(sender);

    UserSession user = registerUser();
    forgot(user.email()).andExpect(status().isAccepted()).andExpect(content().string(""));
    verify(sender).send(eq(user.email()), anyString(), eq("es"));
  }

  @Test
  void forgotStoresOnlyHashSendsLinkAndInvalidatesPreviousTokens() throws Exception {
    UserSession user = registerUser();
    Instant before = Instant.now();
    forgot(user.email()).andExpect(status().isAccepted());
    forgot(user.email()).andExpect(status().isAccepted());
    Instant after = Instant.now();

    ArgumentCaptor<String> links = ArgumentCaptor.forClass(String.class);
    verify(sender, times(2)).send(eq(user.email()), links.capture(), eq("es"));
    List<String> values = links.getAllValues();
    assertThat(values.get(0)).startsWith(LINK_PREFIX);
    assertThat(values.get(1)).startsWith(LINK_PREFIX);
    String firstToken = values.get(0).substring(LINK_PREFIX.length());
    String secondToken = values.get(1).substring(LINK_PREFIX.length());
    assertThat(firstToken).hasSizeGreaterThanOrEqualTo(40).isNotEqualTo(secondToken);

    String firstHash = sha256(firstToken);
    String secondHash = sha256(secondToken);
    assertThat(firstHash).hasSize(64);

    PasswordResetToken first = tokenRepository.findByTokenHash(firstHash).orElseThrow();
    PasswordResetToken second = tokenRepository.findByTokenHash(secondHash).orElseThrow();
    assertThat(first.getTokenHash()).isNotEqualTo(firstToken);
    assertThat(first.getTokenHash()).isEqualTo(firstHash);
    assertThat(first.getUsedAt()).isNotNull();
    assertThat(second.getUsedAt()).isNull();
    assertThat(Duration.between(before, second.getExpiresAt()))
        .isBetween(Duration.ofMinutes(29), Duration.ofMinutes(31));
    assertThat(second.getExpiresAt()).isAfter(after);

    // El primer enlace ya no sirve; el segundo sí.
    reset(firstToken, "nuevaClave123")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("error.invalid.password.reset"));
    reset(secondToken, "nuevaClave123").andExpect(status().isNoContent());
  }

  @Test
  void forgotKeeps202AndPersistsTokenWhenSendingFails() throws Exception {
    UserSession user = registerUser();
    doThrow(new RuntimeException("smtp caído"))
        .when(sender)
        .send(anyString(), anyString(), anyString());

    forgot(user.email()).andExpect(status().isAccepted()).andExpect(content().string(""));

    ArgumentCaptor<String> link = ArgumentCaptor.forClass(String.class);
    verify(sender).send(eq(user.email()), link.capture(), eq("es"));
    String rawToken = link.getValue().substring(LINK_PREFIX.length());
    assertThat(tokenRepository.findByTokenHash(sha256(rawToken))).isPresent();
  }

  @Test
  void resetChangesPasswordConsumesTokenRevokesSessionsAndOtherTokens() throws Exception {
    UserSession user = registerUser();
    TokenPairResponse secondSession = login(user);
    forgot(user.email()).andExpect(status().isAccepted());
    String rawToken = singleSentToken(user.email());

    // Otro token vigente del mismo usuario que debe quedar invalidado.
    String otherRawToken = "otro-token-" + UUID.randomUUID();
    tokenRepository.save(
        new PasswordResetToken(
            user.id(),
            sha256(otherRawToken),
            Instant.now().plus(Duration.ofMinutes(10)),
            Instant.now()));

    reset(rawToken, "nuevaClave123").andExpect(status().isNoContent());

    assertThat(tokenRepository.findByTokenHash(sha256(rawToken)).orElseThrow().getUsedAt())
        .isNotNull();
    assertThat(tokenRepository.findByTokenHash(sha256(otherRawToken)).orElseThrow().getUsedAt())
        .isNotNull();

    mockMvc
        .perform(
            post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(loginBody(user.email(), user.password())))
        .andExpect(status().isUnauthorized());
    mockMvc
        .perform(
            post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(loginBody(user.email(), "nuevaClave123")))
        .andExpect(status().isOk());

    refresh(user.refreshToken()).andExpect(status().isUnauthorized());
    refresh(secondSession.refreshToken()).andExpect(status().isUnauthorized());

    reset(rawToken, "otraClave456")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("error.invalid.password.reset"))
        .andExpect(
            jsonPath("$.detail")
                .value("El enlace para restablecer la contraseña no es válido o ha caducado"));
    mockMvc
        .perform(
            post("/api/v1/auth/password/reset")
                .header("Accept-Language", "en")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of("token", rawToken, "newPassword", "otraClave456"))))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("error.invalid.password.reset"))
        .andExpect(jsonPath("$.detail").value("The password reset link is invalid or has expired"));
  }

  @Test
  void resetRejectsInvalidAndExpiredTokensAndValidatesFields() throws Exception {
    UserSession user = registerUser();

    reset("token-inventado", "nuevaClave123")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("error.invalid.password.reset"));

    String expiredRaw = "caducado-" + UUID.randomUUID();
    tokenRepository.save(
        new PasswordResetToken(
            user.id(),
            sha256(expiredRaw),
            Instant.now().minusSeconds(60),
            Instant.now().minusSeconds(120)));
    reset(expiredRaw, "nuevaClave123")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("error.invalid.password.reset"));
    // La contraseña antigua sigue funcionando tras intentos fallidos.
    login(user);

    forgot(user.email()).andExpect(status().isAccepted());
    String rawToken = singleSentToken(user.email());

    mockMvc
        .perform(
            post("/api/v1/auth/password/reset")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of("token", rawToken, "newPassword", "corta"))))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("error.validation"))
        .andExpect(jsonPath("$.errors[0].field").value("newPassword"));
    // La validación no consume el token.
    reset(rawToken, "nuevaClave123").andExpect(status().isNoContent());

    mockMvc
        .perform(
            post("/api/v1/auth/password/forgot")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("email", "no-es-un-correo"))))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("error.validation"))
        .andExpect(jsonPath("$.errors[0].field").value("email"));
  }

  private org.springframework.test.web.servlet.ResultActions forgot(String email) throws Exception {
    return mockMvc.perform(
        post("/api/v1/auth/password/forgot")
            .contentType(MediaType.APPLICATION_JSON)
            .content(objectMapper.writeValueAsString(Map.of("email", email))));
  }

  private org.springframework.test.web.servlet.ResultActions reset(String token, String password)
      throws Exception {
    return mockMvc.perform(
        post("/api/v1/auth/password/reset")
            .header("Accept-Language", "es")
            .contentType(MediaType.APPLICATION_JSON)
            .content(
                objectMapper.writeValueAsString(Map.of("token", token, "newPassword", password))));
  }

  private org.springframework.test.web.servlet.ResultActions refresh(String refreshToken)
      throws Exception {
    return mockMvc.perform(
        post("/api/v1/auth/refresh")
            .contentType(MediaType.APPLICATION_JSON)
            .content(objectMapper.writeValueAsString(Map.of("refreshToken", refreshToken))));
  }

  private String loginBody(String email, String password) {
    return "{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}";
  }

  private String singleSentToken(String email) {
    ArgumentCaptor<String> link = ArgumentCaptor.forClass(String.class);
    verify(sender).send(eq(email), link.capture(), eq("es"));
    return link.getValue().substring(LINK_PREFIX.length());
  }

  private static String sha256(String value) {
    try {
      byte[] hash =
          MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
      return HexFormat.of().formatHex(hash);
    } catch (NoSuchAlgorithmException exception) {
      throw new IllegalStateException(exception);
    }
  }
}
