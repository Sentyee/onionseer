package io.github.sentyee.despensa.households.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.github.sentyee.despensa.households.domain.HouseholdMemberId;
import io.github.sentyee.despensa.households.domain.HouseholdRole;
import io.github.sentyee.despensa.support.IntegrationTestSupport;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

class HouseholdIntegrationTest extends IntegrationTestSupport {

  @Test
  void createHouseholdMakesCreatorAdminAndUsesDefaults() throws Exception {
    UserSession ana = registerUser();

    HouseholdResponse created = createHousehold(ana, "  Casa de Ana  ");

    assertThat(created.name()).isEqualTo("Casa de Ana");
    assertThat(created.role()).isEqualTo(HouseholdRole.ADMIN);
    assertThat(created.currency()).isEqualTo("EUR");
    assertThat(created.timezone()).isEqualTo("Europe/Madrid");
    assertThat(created.id()).isNotNull();
    assertThat(householdRepository.findById(created.id())).isPresent();
    assertThat(
            householdMemberRepository
                .findById(new HouseholdMemberId(created.id(), ana.id()))
                .orElseThrow()
                .getRole())
        .isEqualTo(HouseholdRole.ADMIN);

    mockMvc
        .perform(get("/api/v1/households").header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalElements").value(1))
        .andExpect(jsonPath("$.content[0].id").value(created.id().toString()))
        .andExpect(jsonPath("$.content[0].role").value("ADMIN"));

    mockMvc
        .perform(
            get("/api/v1/households/{hid}", created.id())
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.name").value("Casa de Ana"))
        .andExpect(jsonPath("$.role").value("ADMIN"));
  }

  @Test
  void createHouseholdValidatesInputAndAcceptsCustomSettings() throws Exception {
    UserSession ana = registerUser();

    postHousehold(ana, Map.of("name", "   "))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.status").value(400));
    postHousehold(ana, Map.of("name", "Casa", "currency", "eur"))
        .andExpect(status().isBadRequest());
    postHousehold(ana, Map.of("name", "Casa", "timezone", "No/Existe"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.status").value(400));

    mockMvc
        .perform(
            post("/api/v1/households")
                .header("Authorization", bearer(ana.accessToken()))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of("name", "Casa", "currency", "USD", "timezone", "America/New_York"))))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.currency").value("USD"))
        .andExpect(jsonPath("$.timezone").value("America/New_York"));
  }

  @Test
  void userFromAnotherHouseholdGetsNotFoundOnEveryEndpointAndNothingChanges() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casaAna = createHousehold(ana, "Casa de Ana");
    UserSession beto = registerUser();
    HouseholdResponse casaBeto = createHousehold(beto, "Casa de Beto");

    // Beto pertenece a su propio hogar, pero no al de Ana: todo debe ser 404, no 403.
    mockMvc
        .perform(
            get("/api/v1/households/{hid}", casaAna.id())
                .header("Authorization", bearer(beto.accessToken())))
        .andExpect(status().isNotFound());
    mockMvc
        .perform(
            get("/api/v1/households/{hid}/members", casaAna.id())
                .header("Authorization", bearer(beto.accessToken())))
        .andExpect(status().isNotFound());
    patchHousehold(beto, casaAna.id(), Map.of("name", "Nombre robado"))
        .andExpect(status().isNotFound());
    deleteHousehold(beto, casaAna.id()).andExpect(status().isNotFound());
    mockMvc
        .perform(
            patch("/api/v1/households/{hid}/members/{uid}", casaAna.id(), ana.id())
                .header("Authorization", bearer(beto.accessToken()))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("role", "MEMBER"))))
        .andExpect(status().isNotFound());
    mockMvc
        .perform(
            delete("/api/v1/households/{hid}/members/{uid}", casaAna.id(), ana.id())
                .header("Authorization", bearer(beto.accessToken())))
        .andExpect(status().isNotFound());
    mockMvc
        .perform(
            post("/api/v1/households/{hid}/invitations", casaAna.id())
                .header("Authorization", bearer(beto.accessToken())))
        .andExpect(status().isNotFound());

    // Nada del hogar de Ana ni de sus miembros cambió.
    assertThat(householdRepository.findById(casaAna.id())).isPresent();
    assertThat(householdRepository.findById(casaAna.id()).orElseThrow().getName())
        .isEqualTo("Casa de Ana");
    assertThat(
            householdMemberRepository
                .findById(new HouseholdMemberId(casaAna.id(), ana.id()))
                .orElseThrow()
                .getRole())
        .isEqualTo(HouseholdRole.ADMIN);
    assertThat(invitationRepository.countByHouseholdId(casaAna.id())).isZero();

    // Cada uno lista solo el suyo; tampoco Ana puede ver el hogar de Beto.
    mockMvc
        .perform(get("/api/v1/households").header("Authorization", bearer(beto.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalElements").value(1))
        .andExpect(jsonPath("$.content[0].id").value(casaBeto.id().toString()));
    mockMvc
        .perform(
            get("/api/v1/households/{hid}", casaBeto.id())
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNotFound());
  }

  @Test
  void memberCannotPerformAdminActionsButCanReadAndLeave() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse hogar = createHousehold(ana, "Casa");
    UserSession beto = registerUser();
    HouseholdResponse joined = addAndReturnMember(ana, hogar.id(), beto);

    assertThat(joined.id()).isEqualTo(hogar.id());
    assertThat(joined.role()).isEqualTo(HouseholdRole.MEMBER);

    mockMvc
        .perform(
            get("/api/v1/households/{hid}", hogar.id())
                .header("Authorization", bearer(beto.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.role").value("MEMBER"));
    mockMvc
        .perform(
            get("/api/v1/households/{hid}/members", hogar.id())
                .header("Authorization", bearer(beto.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalElements").value(2));

    // MEMBER no puede editar/borrar el hogar, invitar, cambiar roles ni expulsar a otro.
    patchHousehold(beto, hogar.id(), Map.of("name", "Otro nombre"))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.status").value(403));
    deleteHousehold(beto, hogar.id()).andExpect(status().isForbidden());
    mockMvc
        .perform(
            post("/api/v1/households/{hid}/invitations", hogar.id())
                .header("Authorization", bearer(beto.accessToken())))
        .andExpect(status().isForbidden());
    mockMvc
        .perform(
            patch("/api/v1/households/{hid}/members/{uid}", hogar.id(), ana.id())
                .header("Authorization", bearer(beto.accessToken()))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("role", "MEMBER"))))
        .andExpect(status().isForbidden());
    mockMvc
        .perform(
            delete("/api/v1/households/{hid}/members/{uid}", hogar.id(), ana.id())
                .header("Authorization", bearer(beto.accessToken())))
        .andExpect(status().isForbidden());

    // Ninguna de las acciones prohibidas cambió el estado.
    assertThat(householdRepository.findById(hogar.id()).orElseThrow().getName()).isEqualTo("Casa");
    assertThat(
            householdMemberRepository
                .findById(new HouseholdMemberId(hogar.id(), ana.id()))
                .orElseThrow()
                .getRole())
        .isEqualTo(HouseholdRole.ADMIN);
    assertThat(invitationRepository.countByHouseholdId(hogar.id())).isEqualTo(1);

    // Salir del hogar sí está permitido para un MEMBER.
    mockMvc
        .perform(
            delete("/api/v1/households/{hid}/members/{uid}", hogar.id(), beto.id())
                .header("Authorization", bearer(beto.accessToken())))
        .andExpect(status().isNoContent());
    mockMvc
        .perform(
            get("/api/v1/households/{hid}", hogar.id())
                .header("Authorization", bearer(beto.accessToken())))
        .andExpect(status().isNotFound());
  }

  @Test
  void adminUpdatesHouseholdPartiallyAndValidatesInput() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse hogar = createHousehold(ana, "Casa");

    patchHousehold(ana, hogar.id(), Map.of("name", "  Mi casa  "))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.name").value("Mi casa"))
        .andExpect(jsonPath("$.currency").value("EUR"))
        .andExpect(jsonPath("$.timezone").value("Europe/Madrid"));

    mockMvc
        .perform(
            patch("/api/v1/households/{hid}", hogar.id())
                .header("Authorization", bearer(ana.accessToken()))
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    objectMapper.writeValueAsString(
                        Map.of("currency", "USD", "timezone", "America/Bogota"))))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.name").value("Mi casa"))
        .andExpect(jsonPath("$.currency").value("USD"))
        .andExpect(jsonPath("$.timezone").value("America/Bogota"));

    patchHousehold(ana, hogar.id(), Map.of("name", "   ")).andExpect(status().isBadRequest());
    patchHousehold(ana, hogar.id(), Map.of("currency", "usd")).andExpect(status().isBadRequest());
    patchHousehold(ana, hogar.id(), Map.of("timezone", "No/Existe"))
        .andExpect(status().isBadRequest());
    patchHousehold(ana, UUID.randomUUID(), Map.of("name", "X")).andExpect(status().isNotFound());
  }

  @Test
  void adminDeletesHouseholdAndMembersLoseAccess() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse hogar = createHousehold(ana, "Casa");
    UserSession beto = registerUser();
    addMember(ana, hogar.id(), beto);
    CreateInvitationResponse pendiente = createInvitation(ana, hogar.id());

    deleteHousehold(ana, hogar.id()).andExpect(status().isNoContent());

    assertThat(householdRepository.findById(hogar.id())).isEmpty();
    assertThat(invitationRepository.findByCode(pendiente.code())).isEmpty();
    mockMvc
        .perform(
            get("/api/v1/households/{hid}", hogar.id())
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNotFound());
    mockMvc
        .perform(
            get("/api/v1/households/{hid}", hogar.id())
                .header("Authorization", bearer(beto.accessToken())))
        .andExpect(status().isNotFound());
    mockMvc
        .perform(get("/api/v1/households").header("Authorization", bearer(beto.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalElements").value(0));
  }

  @Test
  void membersListShowsRolesAndSupportsPagination() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse hogar = createHousehold(ana, "Casa");
    UserSession beto = registerUser();
    addMember(ana, hogar.id(), beto);

    mockMvc
        .perform(
            get("/api/v1/households/{hid}/members", hogar.id())
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalElements").value(2))
        .andExpect(jsonPath("$.totalPages").value(1))
        .andExpect(jsonPath("$.content.length()").value(2));

    mockMvc
        .perform(
            get("/api/v1/households/{hid}/members", hogar.id())
                .param("page", "0")
                .param("size", "1")
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.page").value(0))
        .andExpect(jsonPath("$.size").value(1))
        .andExpect(jsonPath("$.totalElements").value(2))
        .andExpect(jsonPath("$.totalPages").value(2))
        .andExpect(jsonPath("$.content.length()").value(1));

    MvcResult all =
        mockMvc
            .perform(
                get("/api/v1/households/{hid}/members", hogar.id())
                    .header("Authorization", bearer(ana.accessToken())))
            .andExpect(status().isOk())
            .andReturn();
    var content = objectMapper.readTree(all.getResponse().getContentAsString()).get("content");
    assertThat(content.size()).isEqualTo(2);
    var byUser = new java.util.HashMap<UUID, com.fasterxml.jackson.databind.JsonNode>();
    content.forEach(node -> byUser.put(UUID.fromString(node.get("userId").asText()), node));
    assertThat(byUser.get(ana.id()).get("role").asText()).isEqualTo("ADMIN");
    assertThat(byUser.get(ana.id()).get("email").asText()).isEqualTo(ana.email());
    assertThat(byUser.get(beto.id()).get("role").asText()).isEqualTo("MEMBER");
    assertThat(byUser.get(beto.id()).get("email").asText()).isEqualTo(beto.email());
  }

  @Test
  void adminPromotesAndDemotesMember() throws Exception {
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
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.role").value("ADMIN"));

    // Beto ya es ADMIN y puede editar el hogar.
    patchHousehold(beto, hogar.id(), Map.of("name", "Casa de los dos")).andExpect(status().isOk());

    mockMvc
        .perform(
            patch("/api/v1/households/{hid}/members/{uid}", hogar.id(), beto.id())
                .header("Authorization", bearer(ana.accessToken()))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("role", "MEMBER"))))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.role").value("MEMBER"));
    patchHousehold(beto, hogar.id(), Map.of("name", "No permitido"))
        .andExpect(status().isForbidden());

    // Un rol desconocido o ausente es 400; un objetivo que no es miembro, 404.
    mockMvc
        .perform(
            patch("/api/v1/households/{hid}/members/{uid}", hogar.id(), beto.id())
                .header("Authorization", bearer(ana.accessToken()))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"role\":\"OWNER\"}"))
        .andExpect(status().isBadRequest());
    mockMvc
        .perform(
            patch("/api/v1/households/{hid}/members/{uid}", hogar.id(), beto.id())
                .header("Authorization", bearer(ana.accessToken()))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
        .andExpect(status().isBadRequest());
    mockMvc
        .perform(
            patch("/api/v1/households/{hid}/members/{uid}", hogar.id(), UUID.randomUUID())
                .header("Authorization", bearer(ana.accessToken()))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("role", "ADMIN"))))
        .andExpect(status().isNotFound());
  }

  @Test
  void adminOfAnotherHouseholdGetsNotFoundWhenManagingForeignMember() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse hogarAna = createHousehold(ana, "Casa de Ana");
    UserSession beto = registerUser();
    HouseholdResponse hogarBeto = createHousehold(beto, "Casa de Beto");

    mockMvc
        .perform(
            patch("/api/v1/households/{hid}/members/{uid}", hogarAna.id(), beto.id())
                .header("Authorization", bearer(ana.accessToken()))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("role", "MEMBER"))))
        .andExpect(status().isNotFound());
    mockMvc
        .perform(
            delete("/api/v1/households/{hid}/members/{uid}", hogarAna.id(), beto.id())
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNotFound());

    // La membresía de Beto en su propio hogar queda intacta.
    assertThat(
            householdMemberRepository
                .findById(new HouseholdMemberId(hogarBeto.id(), beto.id()))
                .orElseThrow()
                .getRole())
        .isEqualTo(HouseholdRole.ADMIN);
  }

  @Test
  void adminCanExpelMemberAndNonMemberTargetIsNotFound() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse hogar = createHousehold(ana, "Casa");
    UserSession beto = registerUser();
    UserSession carla = registerUser();
    addMember(ana, hogar.id(), beto);
    addMember(ana, hogar.id(), carla);

    mockMvc
        .perform(
            delete("/api/v1/households/{hid}/members/{uid}", hogar.id(), beto.id())
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNoContent());
    assertThat(householdMemberRepository.findById(new HouseholdMemberId(hogar.id(), beto.id())))
        .isEmpty();
    mockMvc
        .perform(
            get("/api/v1/households/{hid}", hogar.id())
                .header("Authorization", bearer(beto.accessToken())))
        .andExpect(status().isNotFound());

    mockMvc
        .perform(
            delete("/api/v1/households/{hid}/members/{uid}", hogar.id(), beto.id())
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNotFound());
    mockMvc
        .perform(
            delete("/api/v1/households/{hid}/members/{uid}", hogar.id(), UUID.randomUUID())
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNotFound());
  }

  @Test
  void lastAdminCannotBeDemotedOrLeave() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse hogar = createHousehold(ana, "Casa");

    // Única admin y único miembro: no puede degradarse ni salir (409).
    mockMvc
        .perform(
            patch("/api/v1/households/{hid}/members/{uid}", hogar.id(), ana.id())
                .header("Authorization", bearer(ana.accessToken()))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("role", "MEMBER"))))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.status").value(409));
    mockMvc
        .perform(
            delete("/api/v1/households/{hid}/members/{uid}", hogar.id(), ana.id())
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isConflict());
    mockMvc
        .perform(
            get("/api/v1/households/{hid}", hogar.id())
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.role").value("ADMIN"));

    // Un MEMBER sí puede salir por su cuenta sin nombrar admin.
    UserSession beto = registerUser();
    addMember(ana, hogar.id(), beto);
    mockMvc
        .perform(
            delete("/api/v1/households/{hid}/members/{uid}", hogar.id(), beto.id())
                .header("Authorization", bearer(beto.accessToken())))
        .andExpect(status().isNoContent());

    // Con dos ADMIN, uno puede salir; el que queda no puede degradarse ni salir.
    UserSession carla = registerUser();
    addMember(ana, hogar.id(), carla);
    mockMvc
        .perform(
            patch("/api/v1/households/{hid}/members/{uid}", hogar.id(), carla.id())
                .header("Authorization", bearer(ana.accessToken()))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("role", "ADMIN"))))
        .andExpect(status().isOk());
    mockMvc
        .perform(
            delete("/api/v1/households/{hid}/members/{uid}", hogar.id(), ana.id())
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNoContent());
    mockMvc
        .perform(
            get("/api/v1/households/{hid}", hogar.id())
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNotFound());
    mockMvc
        .perform(
            patch("/api/v1/households/{hid}/members/{uid}", hogar.id(), carla.id())
                .header("Authorization", bearer(carla.accessToken()))
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("role", "MEMBER"))))
        .andExpect(status().isConflict());
    mockMvc
        .perform(
            delete("/api/v1/households/{hid}/members/{uid}", hogar.id(), carla.id())
                .header("Authorization", bearer(carla.accessToken())))
        .andExpect(status().isConflict());
  }

  @Test
  void myHouseholdsListingIsPaginatedAndContainsOnlyOwn() throws Exception {
    UserSession ana = registerUser();
    createHousehold(ana, "Hogar 1");
    createHousehold(ana, "Hogar 2");
    createHousehold(ana, "Hogar 3");
    UserSession beto = registerUser();
    createHousehold(beto, "Hogar de Beto");

    mockMvc
        .perform(
            get("/api/v1/households")
                .param("page", "0")
                .param("size", "2")
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.page").value(0))
        .andExpect(jsonPath("$.size").value(2))
        .andExpect(jsonPath("$.totalElements").value(3))
        .andExpect(jsonPath("$.totalPages").value(2))
        .andExpect(jsonPath("$.content.length()").value(2));

    mockMvc
        .perform(
            get("/api/v1/households")
                .param("page", "1")
                .param("size", "2")
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalElements").value(3))
        .andExpect(jsonPath("$.content.length()").value(1));
  }

  private org.springframework.test.web.servlet.ResultActions postHousehold(
      UserSession session, Map<String, String> body) throws Exception {
    return mockMvc.perform(
        post("/api/v1/households")
            .header("Authorization", bearer(session.accessToken()))
            .contentType(MediaType.APPLICATION_JSON)
            .content(objectMapper.writeValueAsString(body)));
  }

  private org.springframework.test.web.servlet.ResultActions patchHousehold(
      UserSession session, UUID householdId, Map<String, String> body) throws Exception {
    return mockMvc.perform(
        patch("/api/v1/households/{hid}", householdId)
            .header("Authorization", bearer(session.accessToken()))
            .contentType(MediaType.APPLICATION_JSON)
            .content(objectMapper.writeValueAsString(body)));
  }

  private org.springframework.test.web.servlet.ResultActions deleteHousehold(
      UserSession session, UUID householdId) throws Exception {
    return mockMvc.perform(
        delete("/api/v1/households/{hid}", householdId)
            .header("Authorization", bearer(session.accessToken())));
  }
}
