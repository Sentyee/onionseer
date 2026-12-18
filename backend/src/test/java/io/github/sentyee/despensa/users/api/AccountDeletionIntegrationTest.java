package io.github.sentyee.despensa.users.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.github.sentyee.despensa.auth.api.TokenPairResponse;
import io.github.sentyee.despensa.households.api.CreateInvitationResponse;
import io.github.sentyee.despensa.households.api.HouseholdResponse;
import io.github.sentyee.despensa.households.domain.HouseholdMemberId;
import io.github.sentyee.despensa.households.domain.HouseholdRole;
import io.github.sentyee.despensa.support.IntegrationTestSupport;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

class AccountDeletionIntegrationTest extends IntegrationTestSupport {

  @Test
  void soleMemberDeletesAccountHouseholdAndInvalidatesAllSessions() throws Exception {
    UserSession ana = registerUser();
    TokenPairResponse secondSession = login(ana);
    HouseholdResponse hogar = createHousehold(ana, "Casa");
    CreateInvitationResponse pending = createInvitation(ana, hogar.id());

    mockMvc
        .perform(delete("/api/v1/users/me").header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNoContent());

    assertThat(userRepository.findById(ana.id())).isEmpty();
    assertThat(householdRepository.findById(hogar.id())).isEmpty();
    assertThat(invitationRepository.findByCode(pending.code())).isEmpty();
    assertThat(householdMemberRepository.findById(new HouseholdMemberId(hogar.id(), ana.id())))
        .isEmpty();
    assertThat(refreshStatus(ana.refreshToken())).isEqualTo(401);
    assertThat(refreshStatus(secondSession.refreshToken())).isEqualTo(401);
    // El access token antiguo también deja de valer: el filtro comprueba que la cuenta existe.
    assertThat(getUsersMeStatus(ana.accessToken())).isEqualTo(401);
    mockMvc
        .perform(
            post("/api/v1/households")
                .header("Authorization", bearer(ana.accessToken()))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Fantasma\"}"))
        .andExpect(status().isUnauthorized());
    mockMvc
        .perform(
            post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of("email", ana.email(), "password", ana.password()))))
        .andExpect(status().isUnauthorized());
  }

  @Test
  void soleAdminOfSharedHouseholdGetsConflictAndNothingChanges() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse hogar = createHousehold(ana, "Casa");
    UserSession beto = registerUser();
    addMember(ana, hogar.id(), beto);

    mockMvc
        .perform(delete("/api/v1/users/me").header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.status").value(409));

    assertThat(userRepository.findById(ana.id())).isPresent();
    assertThat(householdRepository.findById(hogar.id())).isPresent();
    assertThat(
            householdMemberRepository
                .findById(new HouseholdMemberId(hogar.id(), ana.id()))
                .orElseThrow()
                .getRole())
        .isEqualTo(HouseholdRole.ADMIN);
    assertThat(
            householdMemberRepository
                .findById(new HouseholdMemberId(hogar.id(), beto.id()))
                .orElseThrow()
                .getRole())
        .isEqualTo(HouseholdRole.MEMBER);
    // La transacción se deshizo entera: la sesión de Ana sigue viva.
    assertThat(refreshStatus(ana.refreshToken())).isEqualTo(200);
    assertThat(getUsersMeStatus(ana.accessToken())).isEqualTo(200);
    mockMvc
        .perform(
            get("/api/v1/households/{hid}", hogar.id())
                .header("Authorization", bearer(beto.accessToken())))
        .andExpect(status().isOk());
  }

  @Test
  void mixedHouseholdsDeletionIsAtomicAndRollsBackEarlierHouseholdDeletion() throws Exception {
    UserSession ana = registerUser();
    UserSession beto = registerUser();

    // Dos hogares con ids ordenados a propósito: el primero (solo Ana) se procesa antes que el
    // segundo (Ana es única ADMIN con Beto dentro), que debe provocar el 409.
    UUID soloAna = UUID.fromString("00000000-0000-0000-0000-000000000001");
    UUID compartido = UUID.fromString("ffffffff-ffff-ffff-ffff-ffffffffffff");
    jdbcTemplate.update("INSERT INTO households (id, name) VALUES (?, ?)", soloAna, "Solo Ana");
    jdbcTemplate.update(
        "INSERT INTO household_members (household_id, user_id, role) VALUES (?, ?, 'ADMIN')",
        soloAna,
        ana.id());
    jdbcTemplate.update(
        "INSERT INTO households (id, name) VALUES (?, ?)", compartido, "Compartido");
    jdbcTemplate.update(
        "INSERT INTO household_members (household_id, user_id, role) VALUES (?, ?, 'ADMIN')",
        compartido,
        ana.id());
    jdbcTemplate.update(
        "INSERT INTO household_members (household_id, user_id, role) VALUES (?, ?, 'MEMBER')",
        compartido,
        beto.id());

    mockMvc
        .perform(delete("/api/v1/users/me").header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isConflict());

    // El hogar "soloAna" ya se había borrado dentro del bucle, pero el rollback lo restauró.
    assertThat(userRepository.findById(ana.id())).isPresent();
    assertThat(householdRepository.findById(soloAna)).isPresent();
    assertThat(householdRepository.findById(compartido)).isPresent();
    assertThat(householdMemberRepository.findById(new HouseholdMemberId(soloAna, ana.id())))
        .isPresent();
    assertThat(householdMemberRepository.findById(new HouseholdMemberId(compartido, ana.id())))
        .isPresent();
    assertThat(refreshStatus(ana.refreshToken())).isEqualTo(200);
  }

  @Test
  void adminWithAnotherAdminLeavesHouseholdAndInvitationSurvivesWithNullCreator() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse hogar = createHousehold(ana, "Casa");
    UserSession beto = registerUser();
    addMember(ana, hogar.id(), beto);
    mockMvc
        .perform(
            patch("/api/v1/households/{hid}/members/{uid}", hogar.id(), beto.id())
                .header("Authorization", bearer(ana.accessToken()))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("role", "ADMIN"))))
        .andExpect(status().isOk());
    CreateInvitationResponse pending = createInvitation(ana, hogar.id());

    mockMvc
        .perform(delete("/api/v1/users/me").header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNoContent());

    assertThat(userRepository.findById(ana.id())).isEmpty();
    assertThat(householdRepository.findById(hogar.id())).isPresent();
    assertThat(householdMemberRepository.findById(new HouseholdMemberId(hogar.id(), ana.id())))
        .isEmpty();
    assertThat(
            householdMemberRepository
                .findById(new HouseholdMemberId(hogar.id(), beto.id()))
                .orElseThrow()
                .getRole())
        .isEqualTo(HouseholdRole.ADMIN);
    assertThat(refreshStatus(ana.refreshToken())).isEqualTo(401);
    assertThat(getUsersMeStatus(ana.accessToken())).isEqualTo(401);

    // created_by pasa a NULL por ON DELETE SET NULL: la invitación sigue existiendo y es usable.
    var stored = invitationRepository.findByCode(pending.code()).orElseThrow();
    assertThat(stored.getCreatedBy()).isNull();
    UserSession carla = registerUser();
    HouseholdResponse joined = joinHousehold(carla, pending.code());
    assertThat(joined.id()).isEqualTo(hogar.id());
    assertThat(joined.role()).isEqualTo(HouseholdRole.MEMBER);
  }

  @Test
  void plainMemberDeletesAccountAndHouseholdRemains() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse hogar = createHousehold(ana, "Casa");
    UserSession beto = registerUser();
    addMember(ana, hogar.id(), beto);

    mockMvc
        .perform(delete("/api/v1/users/me").header("Authorization", bearer(beto.accessToken())))
        .andExpect(status().isNoContent());

    assertThat(userRepository.findById(beto.id())).isEmpty();
    assertThat(householdRepository.findById(hogar.id())).isPresent();
    assertThat(householdMemberRepository.findById(new HouseholdMemberId(hogar.id(), beto.id())))
        .isEmpty();
    assertThat(
            householdMemberRepository
                .findById(new HouseholdMemberId(hogar.id(), ana.id()))
                .orElseThrow()
                .getRole())
        .isEqualTo(HouseholdRole.ADMIN);
    assertThat(refreshStatus(beto.refreshToken())).isEqualTo(401);
    assertThat(getUsersMeStatus(beto.accessToken())).isEqualTo(401);
    mockMvc
        .perform(
            get("/api/v1/households/{hid}", hogar.id())
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isOk());
  }

  private int refreshStatus(String refreshToken) throws Exception {
    return mockMvc
        .perform(
            post("/api/v1/auth/refresh")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("refreshToken", refreshToken))))
        .andReturn()
        .getResponse()
        .getStatus();
  }

  private int getUsersMeStatus(String accessToken) throws Exception {
    return mockMvc
        .perform(get("/api/v1/users/me").header("Authorization", bearer(accessToken)))
        .andReturn()
        .getResponse()
        .getStatus();
  }
}
