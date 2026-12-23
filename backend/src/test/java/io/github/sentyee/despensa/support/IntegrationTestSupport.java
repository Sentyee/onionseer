package io.github.sentyee.despensa.support;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.sentyee.despensa.auth.api.TokenPairResponse;
import io.github.sentyee.despensa.auth.repository.RefreshTokenRepository;
import io.github.sentyee.despensa.households.api.CreateInvitationResponse;
import io.github.sentyee.despensa.households.api.HouseholdResponse;
import io.github.sentyee.despensa.households.repository.HouseholdInvitationRepository;
import io.github.sentyee.despensa.households.repository.HouseholdMemberRepository;
import io.github.sentyee.despensa.households.repository.HouseholdRepository;
import io.github.sentyee.despensa.users.api.UserResponse;
import io.github.sentyee.despensa.users.repository.UserRepository;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.PlatformTransactionManager;
import org.testcontainers.containers.PostgreSQLContainer;

/**
 * Base de los tests de integración del tramo 1b. Levanta un único PostgreSQL Testcontainer
 * (arrancado una vez por JVM) y lo comparte entre clases para no pagar un contenedor por test. Los
 * tests NO son @Transactional: cada petición HTTP debe commitear de verdad; los datos de cada test
 * se aíslan registrando usuarios nuevos con emails únicos.
 */
@SpringBootTest(properties = "notifications.job.cron=-")
@AutoConfigureMockMvc
public abstract class IntegrationTestSupport {

  private static final PostgreSQLContainer<?> POSTGRES =
      new PostgreSQLContainer<>("postgres:16-alpine");

  static {
    POSTGRES.start();
  }

  @DynamicPropertySource
  static void registerDatabase(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
    registry.add("spring.datasource.username", POSTGRES::getUsername);
    registry.add("spring.datasource.password", POSTGRES::getPassword);
  }

  @Autowired protected MockMvc mockMvc;
  @Autowired protected ObjectMapper objectMapper;
  @Autowired protected UserRepository userRepository;
  @Autowired protected RefreshTokenRepository refreshTokenRepository;
  @Autowired protected HouseholdRepository householdRepository;
  @Autowired protected HouseholdMemberRepository householdMemberRepository;
  @Autowired protected HouseholdInvitationRepository invitationRepository;
  @Autowired protected JdbcTemplate jdbcTemplate;
  @Autowired protected PlatformTransactionManager transactionManager;

  /** Usuario recién registrado con su token de acceso y su id. */
  public record UserSession(String email, String password, UUID id, TokenPairResponse tokens) {

    public String accessToken() {
      return tokens.accessToken();
    }

    public String refreshToken() {
      return tokens.refreshToken();
    }
  }

  protected UserSession registerUser() throws Exception {
    return registerUser("user-" + UUID.randomUUID() + "@example.com", "s3cretPass", "Senty");
  }

  protected UserSession registerUser(String email, String password, String displayName)
      throws Exception {
    MvcResult result =
        mockMvc
            .perform(
                post("/api/v1/auth/register")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        objectMapper.writeValueAsString(
                            Map.of(
                                "email", email,
                                "password", password,
                                "displayName", displayName))))
            .andExpect(status().isCreated())
            .andReturn();
    TokenPairResponse tokens =
        objectMapper.readValue(result.getResponse().getContentAsString(), TokenPairResponse.class);
    MvcResult me =
        mockMvc
            .perform(get("/api/v1/users/me").header("Authorization", bearer(tokens.accessToken())))
            .andExpect(status().isOk())
            .andReturn();
    UserResponse user =
        objectMapper.readValue(me.getResponse().getContentAsString(), UserResponse.class);
    return new UserSession(email, password, user.id(), tokens);
  }

  protected TokenPairResponse login(UserSession session) throws Exception {
    MvcResult result =
        mockMvc
            .perform(
                post("/api/v1/auth/login")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        objectMapper.writeValueAsString(
                            Map.of("email", session.email(), "password", session.password()))))
            .andExpect(status().isOk())
            .andReturn();
    return objectMapper.readValue(
        result.getResponse().getContentAsString(), TokenPairResponse.class);
  }

  protected HouseholdResponse createHousehold(UserSession session, String name) throws Exception {
    MvcResult result =
        mockMvc
            .perform(
                post("/api/v1/households")
                    .header("Authorization", bearer(session.accessToken()))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(objectMapper.writeValueAsString(Map.of("name", name))))
            .andExpect(status().isCreated())
            .andReturn();
    return objectMapper.readValue(
        result.getResponse().getContentAsString(), HouseholdResponse.class);
  }

  protected CreateInvitationResponse createInvitation(UserSession session, UUID householdId)
      throws Exception {
    MvcResult result =
        mockMvc
            .perform(
                post("/api/v1/households/{hid}/invitations", householdId)
                    .header("Authorization", bearer(session.accessToken())))
            .andExpect(status().isCreated())
            .andReturn();
    return objectMapper.readValue(
        result.getResponse().getContentAsString(), CreateInvitationResponse.class);
  }

  protected HouseholdResponse joinHousehold(UserSession session, String code) throws Exception {
    MvcResult result = joinRequest(session, code).andExpect(status().isOk()).andReturn();
    return objectMapper.readValue(
        result.getResponse().getContentAsString(), HouseholdResponse.class);
  }

  protected org.springframework.test.web.servlet.ResultActions joinRequest(
      UserSession session, String code) throws Exception {
    return mockMvc.perform(
        post("/api/v1/households/join")
            .header("Authorization", bearer(session.accessToken()))
            .contentType(MediaType.APPLICATION_JSON)
            .content(objectMapper.writeValueAsString(Map.of("code", code))));
  }

  protected void addMember(UserSession admin, UUID householdId, UserSession member)
      throws Exception {
    CreateInvitationResponse invitation = createInvitation(admin, householdId);
    joinHousehold(member, invitation.code());
  }

  protected HouseholdResponse addAndReturnMember(
      UserSession admin, UUID householdId, UserSession member) throws Exception {
    CreateInvitationResponse invitation = createInvitation(admin, householdId);
    return joinHousehold(member, invitation.code());
  }

  protected MvcResult deleteRequest(String url, UserSession session) throws Exception {
    return mockMvc
        .perform(delete(url).header("Authorization", bearer(session.accessToken())))
        .andReturn();
  }

  protected String bearer(String token) {
    return "Bearer " + token;
  }

  protected <T> T parse(MvcResult result, Class<T> type) throws Exception {
    return objectMapper.readValue(result.getResponse().getContentAsString(), type);
  }
}
