package io.github.sentyee.despensa.common.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.github.sentyee.despensa.auth.api.TokenPairResponse;
import io.github.sentyee.despensa.support.IntegrationTestSupport;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

@TestPropertySource(
    properties = {
      "security.rate-limit.enabled=true",
      "security.rate-limit.login.limit=2",
      "security.rate-limit.register.limit=2",
      "security.rate-limit.password-forgot.limit=2",
      "security.rate-limit.password-reset.limit=2",
      "security.rate-limit.refresh.limit=2",
      "security.rate-limit.logout.limit=2",
      "security.rate-limit.barcodes.limit=2"
    })
class RateLimitIntegrationTest extends IntegrationTestSupport {

  @Test
  void loginReturns429WithRetryAfterAndLocalizedMessages() throws Exception {
    String email = uniqueEmail();
    registerAt("10.1.0.1", email);

    for (int i = 0; i < 2; i++) {
      loginAttempt("10.1.0.2", email, "mala", "es").andExpect(status().isUnauthorized());
    }
    MvcResult spanish =
        loginAttempt("10.1.0.2", email, "mala", "es")
            .andExpect(status().isTooManyRequests())
            .andExpect(header().string("Retry-After", org.hamcrest.Matchers.matchesPattern("\\d+")))
            .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
            .andExpect(jsonPath("$.status").value(429))
            .andExpect(jsonPath("$.code").value("error.rate.limit"))
            .andExpect(
                jsonPath("$.detail").value("Demasiadas solicitudes; inténtalo de nuevo más tarde"))
            .andReturn();
    assertThat(Long.parseLong(spanish.getResponse().getHeader("Retry-After"))).isBetween(1L, 60L);

    for (int i = 0; i < 2; i++) {
      loginAttempt("10.1.0.3", email, "mala", "en").andExpect(status().isUnauthorized());
    }
    loginAttempt("10.1.0.3", email, "mala", "en")
        .andExpect(status().isTooManyRequests())
        .andExpect(jsonPath("$.code").value("error.rate.limit"))
        .andExpect(jsonPath("$.detail").value("Too many requests; please try again later"));
  }

  @Test
  void eachAuthRuleHasItsOwnLimitAndBucket() throws Exception {
    for (int i = 0; i < 2; i++) {
      postAt(
              "/api/v1/auth/register",
              "10.2.0.1",
              objectMapper.writeValueAsString(
                  Map.of(
                      "email", uniqueEmail(),
                      "password", "s3cretPass",
                      "displayName", "Test")))
          .andExpect(status().isCreated());
    }
    postAt(
            "/api/v1/auth/register",
            "10.2.0.1",
            objectMapper.writeValueAsString(
                Map.of("email", uniqueEmail(), "password", "s3cretPass", "displayName", "Test")))
        .andExpect(status().isTooManyRequests());

    for (int i = 0; i < 2; i++) {
      postAt(
              "/api/v1/auth/password/forgot",
              "10.2.0.2",
              objectMapper.writeValueAsString(Map.of("email", uniqueEmail())))
          .andExpect(status().isAccepted());
    }
    postAt(
            "/api/v1/auth/password/forgot",
            "10.2.0.2",
            objectMapper.writeValueAsString(Map.of("email", uniqueEmail())))
        .andExpect(status().isTooManyRequests());

    for (int i = 0; i < 2; i++) {
      postAt(
              "/api/v1/auth/password/reset",
              "10.2.0.3",
              objectMapper.writeValueAsString(
                  Map.of("token", "invalido", "newPassword", "nuevaClave123")))
          .andExpect(status().isBadRequest());
    }
    postAt(
            "/api/v1/auth/password/reset",
            "10.2.0.3",
            objectMapper.writeValueAsString(
                Map.of("token", "invalido", "newPassword", "nuevaClave123")))
        .andExpect(status().isTooManyRequests());

    for (int i = 0; i < 2; i++) {
      postAt(
              "/api/v1/auth/refresh",
              "10.2.0.4",
              objectMapper.writeValueAsString(Map.of("refreshToken", "invalido")))
          .andExpect(status().isUnauthorized());
    }
    postAt(
            "/api/v1/auth/refresh",
            "10.2.0.4",
            objectMapper.writeValueAsString(Map.of("refreshToken", "invalido")))
        .andExpect(status().isTooManyRequests());

    for (int i = 0; i < 2; i++) {
      postAt(
              "/api/v1/auth/logout",
              "10.2.0.5",
              objectMapper.writeValueAsString(Map.of("refreshToken", "cualquiera")))
          .andExpect(status().isNoContent());
    }
    postAt(
            "/api/v1/auth/logout",
            "10.2.0.5",
            objectMapper.writeValueAsString(Map.of("refreshToken", "cualquiera")))
        .andExpect(status().isTooManyRequests());

    // Mismo cliente: agotar login no bloquea register.
    String email = uniqueEmail();
    for (int i = 0; i < 2; i++) {
      loginAttempt("10.2.0.6", email, "mala", "es").andExpect(status().isUnauthorized());
    }
    loginAttempt("10.2.0.6", email, "mala", "es").andExpect(status().isTooManyRequests());
    postAt(
            "/api/v1/auth/register",
            "10.2.0.6",
            objectMapper.writeValueAsString(
                Map.of("email", uniqueEmail(), "password", "s3cretPass", "displayName", "Test")))
        .andExpect(status().isCreated());
  }

  @Test
  void barcodesAreLimitedPerAuthenticatedUserAcrossIps() throws Exception {
    String emailA = uniqueEmail();
    String emailB = uniqueEmail();
    TokenPairResponse userA = registerAt("10.3.0.1", emailA);
    TokenPairResponse userB = registerAt("10.3.0.2", emailB);

    barcodeAt("10.3.0.3", userA.accessToken(), "abc").andExpect(status().isBadRequest());
    barcodeAt("10.3.0.4", userA.accessToken(), "abc").andExpect(status().isBadRequest());
    barcodeAt("10.3.0.5", userA.accessToken(), "abc")
        .andExpect(status().isTooManyRequests())
        .andExpect(jsonPath("$.code").value("error.rate.limit"));

    // Otro usuario mantiene su propio cupo aunque comparta IP con el primero.
    barcodeAt("10.3.0.3", userB.accessToken(), "abc").andExpect(status().isBadRequest());
  }

  @Test
  void optionsRequestsAreNotRateLimited() throws Exception {
    for (int i = 0; i < 4; i++) {
      MvcResult result =
          mockMvc.perform(options("/api/v1/auth/login").with(remoteAddr("10.4.0.1"))).andReturn();
      assertThat(result.getResponse().getStatus()).isNotEqualTo(429);
    }
  }

  private org.springframework.test.web.servlet.ResultActions loginAttempt(
      String ip, String email, String password, String language) throws Exception {
    return mockMvc.perform(
        post("/api/v1/auth/login")
            .with(remoteAddr(ip))
            .header("Accept-Language", language)
            .contentType(MediaType.APPLICATION_JSON)
            .content(
                objectMapper.writeValueAsString(Map.of("email", email, "password", password))));
  }

  private org.springframework.test.web.servlet.ResultActions postAt(
      String path, String ip, String body) throws Exception {
    return mockMvc.perform(
        post(path).with(remoteAddr(ip)).contentType(MediaType.APPLICATION_JSON).content(body));
  }

  private org.springframework.test.web.servlet.ResultActions barcodeAt(
      String ip, String accessToken, String code) throws Exception {
    return mockMvc.perform(
        get("/api/v1/barcodes/" + code)
            .with(remoteAddr(ip))
            .header("Authorization", bearer(accessToken)));
  }

  private TokenPairResponse registerAt(String ip, String email) throws Exception {
    MvcResult result =
        postAt(
                "/api/v1/auth/register",
                ip,
                objectMapper.writeValueAsString(
                    Map.of(
                        "email", email,
                        "password", "s3cretPass",
                        "displayName", "Test")))
            .andExpect(status().isCreated())
            .andReturn();
    return objectMapper.readValue(
        result.getResponse().getContentAsString(), TokenPairResponse.class);
  }

  private static RequestPostProcessor remoteAddr(String ip) {
    return request -> {
      request.setRemoteAddr(ip);
      return request;
    };
  }

  private static String uniqueEmail() {
    return "user-" + UUID.randomUUID() + "@example.com";
  }
}
