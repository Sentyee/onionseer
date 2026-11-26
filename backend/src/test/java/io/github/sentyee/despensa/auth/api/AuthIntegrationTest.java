package io.github.sentyee.despensa.auth.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.sentyee.despensa.auth.repository.RefreshTokenRepository;
import io.github.sentyee.despensa.users.repository.UserDietaryProfileRepository;
import io.github.sentyee.despensa.users.repository.UserRepository;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@Testcontainers
@SpringBootTest
@AutoConfigureMockMvc
class AuthIntegrationTest {

  @Container
  static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");

  @DynamicPropertySource
  static void configureDatabase(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", postgres::getJdbcUrl);
    registry.add("spring.datasource.username", postgres::getUsername);
    registry.add("spring.datasource.password", postgres::getPassword);
  }

  @Autowired private MockMvc mockMvc;
  @Autowired private ObjectMapper objectMapper;
  @Autowired private UserRepository userRepository;
  @Autowired private RefreshTokenRepository refreshTokenRepository;
  @Autowired private UserDietaryProfileRepository profileRepository;

  @Test
  void registerNormalizesEmailAndHashesPassword() throws Exception {
    String email = uniqueEmail();

    TokenPairResponse tokens = register(email, "s3cretPass", "Senty", null);

    assertThat(tokens.accessToken()).isNotBlank();
    assertThat(tokens.refreshToken()).isNotBlank();
    assertThat(tokens.expiresIn()).isEqualTo(900);
    assertThat(userRepository.findByEmail(email.toLowerCase())).isPresent();
    String hash = userRepository.findByEmail(email.toLowerCase()).orElseThrow().getPasswordHash();
    assertThat(hash).startsWith("$2").doesNotContain("s3cretPass");

    mockMvc
        .perform(get("/api/v1/users/me").header("Authorization", bearer(tokens.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.email").value(email.toLowerCase()))
        .andExpect(jsonPath("$.locale").value("es"));
  }

  @Test
  void duplicateEmailReturnsConflict() throws Exception {
    String email = uniqueEmail();
    register(email, "s3cretPass", "Senty", null);

    mockMvc
        .perform(
            post("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(registerBody(email, "s3cretPass", "Otro", null)))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.status").value(409));
  }

  @Test
  void loginRejectsWrongPasswordAndAcceptsRightOne() throws Exception {
    String email = uniqueEmail();
    register(email, "s3cretPass", "Senty", null);

    mockMvc
        .perform(
            post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + email + "\",\"password\":\"mala\"}"))
        .andExpect(status().isUnauthorized());

    mockMvc
        .perform(
            post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + email + "\",\"password\":\"s3cretPass\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.accessToken").isNotEmpty());
  }

  @Test
  void refreshRotatesAndDetectsReuse() throws Exception {
    String email = uniqueEmail();
    TokenPairResponse first = register(email, "s3cretPass", "Senty", null);

    MvcResult rotated =
        mockMvc
            .perform(
                post("/api/v1/auth/refresh")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"refreshToken\":\"" + first.refreshToken() + "\"}"))
            .andExpect(status().isOk())
            .andReturn();
    TokenPairResponse second =
        objectMapper.readValue(rotated.getResponse().getContentAsString(), TokenPairResponse.class);

    assertThat(second.refreshToken()).isNotEqualTo(first.refreshToken());

    // Reutilizar el token ya rotado invalida todas las sesiones del usuario.
    mockMvc
        .perform(
            post("/api/v1/auth/refresh")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"refreshToken\":\"" + first.refreshToken() + "\"}"))
        .andExpect(status().isUnauthorized());

    mockMvc
        .perform(
            post("/api/v1/auth/refresh")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"refreshToken\":\"" + second.refreshToken() + "\"}"))
        .andExpect(status().isUnauthorized());

    UUID userId = userRepository.findByEmail(email).orElseThrow().getId();
    assertThat(refreshTokenRepository.findAllByUserIdAndRevokedFalse(userId)).isEmpty();
  }

  @Test
  void logoutRevokesTheSession() throws Exception {
    TokenPairResponse tokens = register(uniqueEmail(), "s3cretPass", "Senty", null);

    mockMvc
        .perform(
            post("/api/v1/auth/logout")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"refreshToken\":\"" + tokens.refreshToken() + "\"}"))
        .andExpect(status().isNoContent());

    mockMvc
        .perform(
            post("/api/v1/auth/refresh")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"refreshToken\":\"" + tokens.refreshToken() + "\"}"))
        .andExpect(status().isUnauthorized());
  }

  @Test
  void profileEndpointsUpdateUserAndDietaryProfile() throws Exception {
    String email = uniqueEmail();
    TokenPairResponse tokens = register(email, "s3cretPass", "Senty", null);

    mockMvc
        .perform(
            patch("/api/v1/users/me")
                .header("Authorization", bearer(tokens.accessToken()))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"displayName\":\"Nuevo nombre\",\"locale\":\"en\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.displayName").value("Nuevo nombre"))
        .andExpect(jsonPath("$.locale").value("en"));

    mockMvc
        .perform(
            put("/api/v1/users/me/dietary-profile")
                .header("Authorization", bearer(tokens.accessToken()))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"dietType\":null,\"allergies\":[\"gluten\",\"leche\"]}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.allergies.length()").value(2));

    UUID userId = userRepository.findByEmail(email).orElseThrow().getId();
    assertThat(profileRepository.findById(userId)).isPresent();
    assertThat(profileRepository.findById(userId).orElseThrow().getAllergies())
        .containsExactly("gluten", "leche");
  }

  @Test
  void protectedEndpointRequiresToken() throws Exception {
    mockMvc.perform(get("/api/v1/users/me")).andExpect(status().isUnauthorized());
  }

  @Test
  void invalidBodyUsesProblemDetailWithFieldErrors() throws Exception {
    mockMvc
        .perform(
            post("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"bad\",\"password\":\"x\",\"displayName\":\"\"}"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.status").value(400))
        .andExpect(jsonPath("$.errors.length()").value(3));
  }

  @Test
  void openApiIsPublicAndDocumentsBearerAuth() throws Exception {
    mockMvc
        .perform(get("/v3/api-docs"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.components.securitySchemes.bearerAuth.scheme").value("bearer"));
  }

  private TokenPairResponse register(String email, String password, String name, String locale)
      throws Exception {
    MvcResult result =
        mockMvc
            .perform(
                post("/api/v1/auth/register")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(registerBody(email, password, name, locale)))
            .andExpect(status().isCreated())
            .andReturn();
    return objectMapper.readValue(
        result.getResponse().getContentAsString(), TokenPairResponse.class);
  }

  private String registerBody(String email, String password, String name, String locale) {
    String localePart = locale == null ? "" : ",\"locale\":\"" + locale + "\"";
    return "{\"email\":\""
        + email
        + "\",\"password\":\""
        + password
        + "\",\"displayName\":\""
        + name
        + "\""
        + localePart
        + "}";
  }

  private String bearer(String token) {
    return "Bearer " + token;
  }

  private String uniqueEmail() {
    return "user-" + UUID.randomUUID() + "@example.com";
  }
}
