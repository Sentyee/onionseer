package io.github.sentyee.despensa.common.config;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.github.sentyee.despensa.auth.api.TokenPairResponse;
import java.nio.charset.StandardCharsets;
import java.security.KeyPairGenerator;
import java.security.NoSuchAlgorithmException;
import java.util.Base64;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import tools.jackson.databind.ObjectMapper;

@Testcontainers
@SpringBootTest
@ActiveProfiles("prod")
@AutoConfigureMockMvc
class ProdProfileIntegrationTest {

  @Container
  static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

  private static final String PRIVATE_KEY = testPrivateKeyPem().replace("\n", "\\n");

  @DynamicPropertySource
  static void configure(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", postgres::getJdbcUrl);
    registry.add("spring.datasource.username", postgres::getUsername);
    registry.add("spring.datasource.password", postgres::getPassword);
    registry.add("notifications.job.cron", () -> "-");
    registry.add("security.jwt.secret", () -> "prod-integration-jwt-secret-0123456789abcdef0123");
    registry.add("notifications.push.mode", () -> "firebase");
    registry.add("notifications.push.project-id", () -> "onionseer-test");
    registry.add(
        "notifications.push.client-email", () -> "firebase@onionseer-test.iam.gserviceaccount.com");
    registry.add("notifications.push.private-key", () -> PRIVATE_KEY);
    registry.add("barcodes.provider.user-agent", () -> "Onionseer/1.0 (contact@onionseer.app)");
    registry.add("password-reset.mode", () -> "smtp");
    registry.add("spring.mail.host", () -> "smtp.onionseer.app");
    registry.add("password-reset.from", () -> "no-reply@onionseer.app");
  }

  @Autowired private MockMvc mockMvc;
  @Autowired private ObjectMapper objectMapper;

  private static String testPrivateKeyPem() {
    try {
      KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
      generator.initialize(2048);
      byte[] pkcs8 = generator.generateKeyPair().getPrivate().getEncoded();
      String base64 =
          Base64.getMimeEncoder(64, "\n".getBytes(StandardCharsets.US_ASCII)).encodeToString(pkcs8);
      return "-----BEGIN PRIVATE KEY-----\n" + base64 + "\n-----END PRIVATE KEY-----\n";
    } catch (NoSuchAlgorithmException ex) {
      throw new IllegalStateException(ex);
    }
  }

  @Test
  void startsWithProductionSecretsAndDisablesSwagger() throws Exception {
    mockMvc
        .perform(get("/actuator/health"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("UP"))
        .andExpect(jsonPath("$.components").doesNotExist());
    mockMvc.perform(get("/v3/api-docs")).andExpect(status().isNotFound());
    mockMvc.perform(get("/swagger-ui.html")).andExpect(status().isNotFound());
    mockMvc.perform(get("/swagger-ui/index.html")).andExpect(status().isNotFound());
  }

  @Test
  void actuatorOnlyExposesHealth() throws Exception {
    MvcResult registration =
        mockMvc
            .perform(
                post("/api/v1/auth/register")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        objectMapper.writeValueAsString(
                            Map.of(
                                "email", "prod-" + UUID.randomUUID() + "@example.com",
                                "password", "s3cretPass",
                                "displayName", "Prod"))))
            .andExpect(status().isCreated())
            .andReturn();
    TokenPairResponse tokens =
        objectMapper.readValue(
            registration.getResponse().getContentAsString(), TokenPairResponse.class);

    mockMvc
        .perform(get("/actuator/info").header("Authorization", "Bearer " + tokens.accessToken()))
        .andExpect(status().isNotFound());
    mockMvc
        .perform(get("/actuator/env").header("Authorization", "Bearer " + tokens.accessToken()))
        .andExpect(status().isNotFound());
  }

  @Test
  void securityHeadersArePresent() throws Exception {
    mockMvc
        .perform(get("/api/v1/users/me"))
        .andExpect(status().isUnauthorized())
        .andExpect(header().string("X-Content-Type-Options", "nosniff"))
        .andExpect(header().string("X-Frame-Options", "DENY"));
  }
}
