package io.github.sentyee.despensa.notifications.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.github.sentyee.despensa.households.api.HouseholdResponse;
import io.github.sentyee.despensa.support.InventoryTestSupport;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

class NotificationPreferencesIntegrationTest extends InventoryTestSupport {

  private String prefsUrl(UUID householdId) {
    return "/api/v1/households/" + householdId + "/notification-preferences";
  }

  @Test
  void defaultsAndPerUserPerHouseholdPreferences() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa");
    UserSession beto = registerUser();
    addAndReturnMember(ana, casa.id(), beto);

    // Sin fila: valores por defecto y no se crea nada al leer.
    mockMvc
        .perform(get(prefsUrl(casa.id())).header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.daysBeforeDefault").value(3))
        .andExpect(jsonPath("$.dailySummary").value(false))
        .andExpect(jsonPath("$.summaryTime").value("09:00"));
    assertThat(
            jdbcTemplate.queryForObject(
                "select count(*) from notification_preferences where household_id = ?",
                Integer.class,
                casa.id()))
        .isZero();

    // Ana guarda sus preferencias.
    putJson(
            prefsUrl(casa.id()),
            ana,
            Map.of("daysBeforeDefault", 5, "dailySummary", true, "summaryTime", "08:30"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.daysBeforeDefault").value(5))
        .andExpect(jsonPath("$.dailySummary").value(true))
        .andExpect(jsonPath("$.summaryTime").value("08:30"));
    mockMvc
        .perform(get(prefsUrl(casa.id())).header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.daysBeforeDefault").value(5))
        .andExpect(jsonPath("$.dailySummary").value(true))
        .andExpect(jsonPath("$.summaryTime").value("08:30"));

    // Beto es MEMBER y tiene sus propias preferencias (puede editarlas).
    mockMvc
        .perform(get(prefsUrl(casa.id())).header("Authorization", bearer(beto.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.daysBeforeDefault").value(3))
        .andExpect(jsonPath("$.dailySummary").value(false));
    putJson(
            prefsUrl(casa.id()),
            beto,
            Map.of("daysBeforeDefault", 1, "dailySummary", false, "summaryTime", "10:15"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.daysBeforeDefault").value(1))
        .andExpect(jsonPath("$.summaryTime").value("10:15"));

    // Ana sigue con las suyas y en otro hogar tiene otras distintas.
    mockMvc
        .perform(get(prefsUrl(casa.id())).header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.daysBeforeDefault").value(5));
    HouseholdResponse playa = createHousehold(ana, "Playa");
    mockMvc
        .perform(get(prefsUrl(playa.id())).header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.daysBeforeDefault").value(3))
        .andExpect(jsonPath("$.dailySummary").value(false));

    // Campos omitidos en el PUT toman los valores por defecto.
    putJson(prefsUrl(playa.id()), ana, Map.of("dailySummary", true))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.daysBeforeDefault").value(3))
        .andExpect(jsonPath("$.dailySummary").value(true))
        .andExpect(jsonPath("$.summaryTime").value("09:00"));
  }

  @Test
  void validatesRangesAndTimeFormatAndRejectsNonMembersWithNotFound() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa");
    UserSession beto = registerUser();
    addAndReturnMember(ana, casa.id(), beto);
    UserSession ajeno = registerUser();

    putJson(
            prefsUrl(casa.id()),
            ana,
            Map.of("daysBeforeDefault", 5, "dailySummary", true, "summaryTime", "08:30"))
        .andExpect(status().isOk());

    putJson(
            prefsUrl(casa.id()),
            ana,
            Map.of("daysBeforeDefault", 0, "dailySummary", false, "summaryTime", "09:00"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.status").value(400))
        .andExpect(jsonPath("$.errors[0].field").value("daysBeforeDefault"));
    putJson(
            prefsUrl(casa.id()),
            ana,
            Map.of("daysBeforeDefault", 31, "dailySummary", false, "summaryTime", "09:00"))
        .andExpect(status().isBadRequest());
    putJson(
            prefsUrl(casa.id()),
            ana,
            Map.of("daysBeforeDefault", 3, "dailySummary", true, "summaryTime", "25:00"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("summaryTime"));
    putJson(
            prefsUrl(casa.id()),
            ana,
            Map.of("daysBeforeDefault", 3, "dailySummary", true, "summaryTime", "9:00"))
        .andExpect(status().isBadRequest());
    putJson(
            prefsUrl(casa.id()),
            ana,
            Map.of("daysBeforeDefault", 3, "dailySummary", true, "summaryTime", "08:60"))
        .andExpect(status().isBadRequest());

    // Los intentos inválidos no tocaron lo guardado.
    mockMvc
        .perform(get(prefsUrl(casa.id())).header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.daysBeforeDefault").value(5))
        .andExpect(jsonPath("$.summaryTime").value("08:30"));

    // Un usuario de otro hogar recibe 404 en GET y PUT (no 403) y no escribe nada.
    mockMvc
        .perform(get(prefsUrl(casa.id())).header("Authorization", bearer(ajeno.accessToken())))
        .andExpect(status().isNotFound());
    putJson(
            prefsUrl(casa.id()),
            ajeno,
            Map.of("daysBeforeDefault", 7, "dailySummary", false, "summaryTime", "09:00"))
        .andExpect(status().isNotFound());
    assertThat(
            jdbcTemplate.queryForObject(
                "select count(*) from notification_preferences where user_id = ?",
                Integer.class,
                ajeno.id()))
        .isZero();

    // Sin sesión: 401.
    mockMvc.perform(get(prefsUrl(casa.id()))).andExpect(status().isUnauthorized());
    MvcResult result =
        mockMvc
            .perform(
                put(prefsUrl(casa.id()))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        objectMapper.writeValueAsString(
                            Map.of(
                                "daysBeforeDefault",
                                3,
                                "dailySummary",
                                true,
                                "summaryTime",
                                "09:00"))))
            .andExpect(status().isUnauthorized())
            .andReturn();
    assertThat(result.getResponse().getStatus()).isEqualTo(401);
  }
}
