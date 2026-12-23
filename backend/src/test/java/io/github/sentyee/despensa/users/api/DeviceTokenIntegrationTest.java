package io.github.sentyee.despensa.users.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.github.sentyee.despensa.support.IntegrationTestSupport;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

class DeviceTokenIntegrationTest extends IntegrationTestSupport {

  private org.springframework.test.web.servlet.ResultActions postDevice(
      UserSession session, Object body) throws Exception {
    return mockMvc.perform(
        post("/api/v1/users/me/devices")
            .header("Authorization", bearer(session.accessToken()))
            .contentType(MediaType.APPLICATION_JSON)
            .content(objectMapper.writeValueAsString(body)));
  }

  private org.springframework.test.web.servlet.ResultActions deleteDevice(
      UserSession session, Object body) throws Exception {
    return mockMvc.perform(
        delete("/api/v1/users/me/devices")
            .header("Authorization", bearer(session.accessToken()))
            .contentType(MediaType.APPLICATION_JSON)
            .content(objectMapper.writeValueAsString(body)));
  }

  private int countTokens(java.util.UUID userId, String token) {
    return jdbcTemplate.queryForObject(
        "select count(*) from device_tokens where user_id = ? and fcm_token = ?",
        Integer.class,
        userId,
        token);
  }

  @Test
  void registerAndUnregisterAreIdempotentAndScopedToTheAuthenticatedUser() throws Exception {
    UserSession ana = registerUser();
    UserSession beto = registerUser();

    postDevice(ana, Map.of("fcmToken", "  fcm-ana  ")).andExpect(status().isNoContent());
    assertThat(countTokens(ana.id(), "fcm-ana")).isEqualTo(1);

    // Reintento idempotente: no duplica y refresca last_seen.
    jdbcTemplate.update(
        "update device_tokens set last_seen = '2000-01-01T00:00:00Z' where user_id = ?", ana.id());
    postDevice(ana, Map.of("fcmToken", "fcm-ana")).andExpect(status().isNoContent());
    assertThat(countTokens(ana.id(), "fcm-ana")).isEqualTo(1);
    assertThat(
            jdbcTemplate.queryForObject(
                "select last_seen > '2000-01-01T00:00:00Z' from device_tokens where user_id = ? and fcm_token = ?",
                Boolean.class,
                ana.id(),
                "fcm-ana"))
        .isTrue();

    // El mismo móvil/token para otro usuario es otra fila: la baja de Ana no toca a Beto.
    postDevice(beto, Map.of("fcmToken", "fcm-ana")).andExpect(status().isNoContent());
    assertThat(countTokens(beto.id(), "fcm-ana")).isEqualTo(1);

    deleteDevice(ana, Map.of("fcmToken", "fcm-ana")).andExpect(status().isNoContent());
    assertThat(countTokens(ana.id(), "fcm-ana")).isZero();
    assertThat(countTokens(beto.id(), "fcm-ana")).isEqualTo(1);

    // Borrar de nuevo o un token inexistente sigue siendo 204.
    deleteDevice(ana, Map.of("fcmToken", "fcm-ana")).andExpect(status().isNoContent());
    deleteDevice(ana, Map.of("fcmToken", "no-existe")).andExpect(status().isNoContent());

    deleteDevice(beto, Map.of("fcmToken", "fcm-ana")).andExpect(status().isNoContent());
    assertThat(countTokens(beto.id(), "fcm-ana")).isZero();
  }

  @Test
  void validatesTokenAndRequiresAuthentication() throws Exception {
    UserSession ana = registerUser();

    postDevice(ana, Map.of("fcmToken", "   ")).andExpect(status().isBadRequest());
    postDevice(ana, Map.of("fcmToken", "x".repeat(513))).andExpect(status().isBadRequest());
    deleteDevice(ana, Map.of("fcmToken", "   ")).andExpect(status().isBadRequest());
    deleteDevice(ana, Map.of("fcmToken", "x".repeat(513))).andExpect(status().isBadRequest());

    // Sin Bearer no se puede registrar ni dar de baja.
    mockMvc
        .perform(
            post("/api/v1/users/me/devices")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("fcmToken", "fcm-sin-auth"))))
        .andExpect(status().isUnauthorized());
    mockMvc
        .perform(
            delete("/api/v1/users/me/devices")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("fcmToken", "fcm-sin-auth"))))
        .andExpect(status().isUnauthorized());

    postDevice(ana, Map.of("fcmToken", "x".repeat(512))).andExpect(status().isNoContent());
  }
}
