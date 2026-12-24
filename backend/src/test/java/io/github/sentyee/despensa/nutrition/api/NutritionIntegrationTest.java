package io.github.sentyee.despensa.nutrition.api;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.github.sentyee.despensa.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;

class NutritionIntegrationTest extends IntegrationTestSupport {

  @Test
  void requiresSession() throws Exception {
    mockMvc.perform(get("/api/v1/nutrition/targets")).andExpect(status().isUnauthorized());
  }

  @Test
  void returnsVersionedTargetsForAllGroups() throws Exception {
    UserSession ana = registerUser();

    mockMvc
        .perform(
            get("/api/v1/nutrition/targets").header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.version").value("1"))
        .andExpect(jsonPath("$.updatedAt").value("2026-01-01T00:00:00Z"))
        .andExpect(jsonPath("$.groups.length()").value(9))
        .andExpect(jsonPath("$.groups[0].group").value("FRUTA"))
        .andExpect(jsonPath("$.groups[0].weeklyTargetRations").value(14))
        .andExpect(jsonPath("$.groups[0].serving.grams").value(120))
        .andExpect(jsonPath("$.groups[0].serving.milliliters").value(120))
        .andExpect(jsonPath("$.groups[0].serving.units").value(1))
        .andExpect(jsonPath("$.groups[8].group").value("OTROS"))
        .andExpect(jsonPath("$.groups[8].weeklyTargetRations").value(0));
  }
}
