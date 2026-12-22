package io.github.sentyee.despensa.catalog.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import io.github.sentyee.despensa.support.IntegrationTestSupport;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MvcResult;

class CatalogIntegrationTest extends IntegrationTestSupport {

  private static final String CALABAZA_ID = "00000000-0000-4000-8000-000000000031";

  @Test
  void foodsEndpointRequiresSessionReturnsFullCatalogAndSupportsSpanishEnglishSearch()
      throws Exception {
    mockMvc.perform(get("/api/v1/catalog/foods")).andExpect(status().isUnauthorized());

    UserSession ana = registerUser();
    MvcResult allResult =
        mockMvc
            .perform(
                get("/api/v1/catalog/foods").header("Authorization", bearer(ana.accessToken())))
            .andExpect(status().isOk())
            .andReturn();
    JsonNode all = objectMapper.readTree(allResult.getResponse().getContentAsString());
    assertThat(all.isArray()).isTrue();
    assertThat(all.size()).isEqualTo(200);

    JsonNode calabaza = findFood(all, "Calabaza");
    assertThat(calabaza).isNotNull();
    assertThat(calabaza.get("id").asText()).isEqualTo(CALABAZA_ID);
    assertThat(calabaza.get("nameEn").asText()).isEqualTo("Pumpkin");
    assertThat(calabaza.get("foodGroup").asText()).isEqualTo("VERDURA");
    assertThat(calabaza.get("defaultUnit").asText()).isEqualTo("KG");
    assertThat(calabaza.get("createdAt").asText()).isNotBlank();
    assertThat(calabaza.get("updatedAt").asText()).isNotBlank();

    // Búsqueda sin distinguir mayúsculas ni acentos, por nombre es o en.
    mockMvc
        .perform(
            get("/api/v1/catalog/foods")
                .param("q", "CALABAZA")
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.length()").value(1))
        .andExpect(jsonPath("$[0].nameEs").value("Calabaza"));

    mockMvc
        .perform(
            get("/api/v1/catalog/foods")
                .param("q", "arandano")
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.length()").value(1))
        .andExpect(jsonPath("$[0].nameEs").value("Arándano"));

    mockMvc
        .perform(
            get("/api/v1/catalog/foods")
                .param("q", "strawberry")
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.length()").value(1))
        .andExpect(jsonPath("$[0].nameEs").value("Fresa"));

    mockMvc
        .perform(
            get("/api/v1/catalog/foods")
                .param("q", "no-existe-este-alimento")
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.length()").value(0));
  }

  @Test
  void shelfLifeRulesEndpointReturnsAllAndFiltersIncrementallyBySince() throws Exception {
    UserSession ana = registerUser();
    MvcResult allResult =
        mockMvc
            .perform(
                get("/api/v1/catalog/shelf-life-rules")
                    .header("Authorization", bearer(ana.accessToken())))
            .andExpect(status().isOk())
            .andReturn();
    JsonNode all = objectMapper.readTree(allResult.getResponse().getContentAsString());
    assertThat(all.isArray()).isTrue();
    assertThat(all.size()).isEqualTo(127);
    for (JsonNode rule : all) {
      assertThat(rule.get("updatedAt").asText()).isNotBlank();
      assertThat((rule.get("foodId").isNull() ? 0 : 1) + (rule.get("foodGroup").isNull() ? 0 : 1))
          .isEqualTo(1);
    }

    JsonNode calabazaPantry = findRule(all, CALABAZA_ID, "PANTRY", "SEALED");
    assertThat(calabazaPantry).isNotNull();
    assertThat(calabazaPantry.get("days").asInt()).isEqualTo(90);
    assertThat(calabazaPantry.get("foodGroup").isNull()).isTrue();
    assertThat(calabazaPantry.get("notesEs").asText()).isNotBlank();
    JsonNode calabazaFridge = findRule(all, CALABAZA_ID, "FRIDGE", "OPENED");
    assertThat(calabazaFridge).isNotNull();
    assertThat(calabazaFridge.get("days").asInt()).isEqualTo(5);
    JsonNode calabazaFreezer = findRule(all, CALABAZA_ID, "FREEZER", "SEALED");
    assertThat(calabazaFreezer).isNotNull();
    assertThat(calabazaFreezer.get("days").asInt()).isEqualTo(300);

    // Platos preparados: el grupo tiene las siete combinaciones (6 con ubicación + THAWED).
    long platoRules = 0;
    for (JsonNode rule : all) {
      if ("PLATO_PREPARADO".equals(rule.get("foodGroup").asText())) {
        platoRules++;
      }
    }
    assertThat(platoRules).isEqualTo(7);

    // since futuro: nada. since anterior al seed (con offset horario): todo.
    mockMvc
        .perform(
            get("/api/v1/catalog/shelf-life-rules")
                .param("since", "2999-01-01T00:00:00Z")
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.length()").value(0));
    mockMvc
        .perform(
            get("/api/v1/catalog/shelf-life-rules")
                .param("since", "2025-01-01T01:00:00+01:00")
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.length()").value(127));

    // Una regla actualizada después del instante pedido vuelve a viajar en el incremental.
    Instant later = Instant.parse("2027-02-03T04:05:06Z");
    String updatedRuleId = all.get(0).get("id").asText();
    jdbcTemplate.update(
        "update shelf_life_rules set updated_at = ?, days = 99 where id = ?::uuid",
        Timestamp.from(later),
        updatedRuleId);
    mockMvc
        .perform(
            get("/api/v1/catalog/shelf-life-rules")
                .param("since", "2026-06-01T00:00:00Z")
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.length()").value(1))
        .andExpect(jsonPath("$[0].id").value(updatedRuleId))
        .andExpect(jsonPath("$[0].days").value(99))
        .andExpect(jsonPath("$[0].updatedAt").value("2027-02-03T04:05:06Z"));

    mockMvc
        .perform(
            get("/api/v1/catalog/shelf-life-rules")
                .param("since", "no-es-un-instante")
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.detail").isNotEmpty());
  }

  @Test
  void seededCatalogAndRulesAreValid() {
    assertThat(queryInt("select count(*) from food_catalog")).isEqualTo(200);
    assertThat(
            queryInt(
                "select count(*) from food_catalog where length(btrim(name_es)) = 0"
                    + " or length(btrim(name_en)) = 0"))
        .isZero();
    assertThat(
            queryInt(
                "select count(*) from food_catalog where food_group not in"
                    + " ('FRUTA','VERDURA','PROTEINA','CEREAL','LEGUMBRE','LACTEO','GRASA',"
                    + " 'PLATO_PREPARADO','OTROS')"))
        .isZero();
    assertThat(
            queryInt(
                "select count(*) from food_catalog where default_unit not in"
                    + " ('UNIT','G','KG','ML','L')"))
        .isZero();
    assertThat(
            queryInt(
                "select count(*) from (select name_es from food_catalog group by name_es"
                    + " having count(*) > 1) duplicated"))
        .isZero();
    assertThat(
            queryInt(
                "select count(*) from (select name_en from food_catalog group by name_en"
                    + " having count(*) > 1) duplicated"))
        .isZero();

    assertThat(queryInt("select count(*) from shelf_life_rules")).isEqualTo(127);
    assertThat(
            queryInt(
                "select count(*) from shelf_life_rules where"
                    + " (food_id is not null) = (food_group is not null)"))
        .isZero();
    assertThat(
            queryInt(
                "select count(*) from shelf_life_rules where food_group is not null and"
                    + " food_group not in ('FRUTA','VERDURA','PROTEINA','CEREAL','LEGUMBRE',"
                    + " 'LACTEO','GRASA','PLATO_PREPARADO','OTROS')"))
        .isZero();
    assertThat(
            queryInt(
                "select count(*) from shelf_life_rules where (state = 'THAWED' and location is"
                    + " not null) or (state in ('SEALED','OPENED') and location is null)"))
        .isZero();
    assertThat(queryInt("select count(*) from shelf_life_rules where days <= 0")).isZero();
    assertThat(
            queryInt(
                "select count(*) from (select coalesce(food_id::text, food_group),"
                    + " coalesce(location, ''), state from shelf_life_rules"
                    + " group by 1, 2, 3 having count(*) > 1) duplicated"))
        .isZero();
    assertThat(
            queryInt(
                "select count(distinct food_group) from shelf_life_rules where food_group is not null"))
        .isEqualTo(9);
    assertThat(
            queryInt("select count(*) from shelf_life_rules where food_group = 'PLATO_PREPARADO'"))
        .isEqualTo(7);
    assertThat(
            queryInt(
                "select count(*) from shelf_life_rules where food_id = '"
                    + CALABAZA_ID
                    + "'::uuid"))
        .isEqualTo(3);
  }

  private int queryInt(String sql) {
    Integer value = jdbcTemplate.queryForObject(sql, Integer.class);
    return value == null ? 0 : value;
  }

  private JsonNode findFood(JsonNode foods, String nameEs) {
    for (JsonNode food : foods) {
      if (nameEs.equals(food.get("nameEs").asText())) {
        return food;
      }
    }
    return null;
  }

  private JsonNode findRule(JsonNode rules, String foodId, String location, String state) {
    List<JsonNode> matches = new ArrayList<>();
    for (JsonNode rule : rules) {
      if (foodId.equals(rule.get("foodId").asText())
          && location.equals(rule.get("location").asText())
          && state.equals(rule.get("state").asText())) {
        matches.add(rule);
      }
    }
    assertThat(matches).hasSize(1);
    return matches.get(0);
  }
}
