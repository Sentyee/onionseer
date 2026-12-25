package io.github.sentyee.despensa.nutrition.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import io.github.sentyee.despensa.households.api.HouseholdResponse;
import io.github.sentyee.despensa.inventory.api.InventoryItemResponse;
import io.github.sentyee.despensa.inventory.api.ProductResponse;
import io.github.sentyee.despensa.support.InventoryTestSupport;
import java.math.BigDecimal;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.TemporalAdjusters;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MvcResult;

class DietSuggestionsIntegrationTest extends InventoryTestSupport {

  private static final ZoneId MADRID = ZoneId.of("Europe/Madrid");
  private static final UUID MANZANA_FOOD = UUID.fromString("00000000-0000-4000-8000-000000000001");

  @Test
  void returnsDeterministicSuggestionsAndEnforcesSessionMembershipAndForeignHousehold()
      throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana", "Europe/Madrid");

    mockMvc.perform(get(suggestionsUrl(casa.id()))).andExpect(status().isUnauthorized());

    UserSession beto = registerUser();
    HouseholdResponse otraCasa = createHousehold(beto, "Casa de Beto", "Europe/Madrid");
    mockMvc
        .perform(
            get(suggestionsUrl(otraCasa.id())).header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNotFound());

    UserSession carlos = registerUser();
    addMember(ana, casa.id(), carlos);

    JsonNode first = getSuggestions(carlos, casa.id());
    LocalDate today = LocalDate.now(MADRID);
    LocalDate weekStart = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
    assertThat(first.get("weekStart").asText()).isEqualTo(weekStart.toString());
    assertThat(first.get("weekEnd").asText()).isEqualTo(weekStart.plusDays(6).toString());
    assertThat(first.get("inProgress").asBoolean()).isTrue();
    assertThat(first.get("elapsedDays").asInt()).isEqualTo(today.getDayOfWeek().getValue());

    JsonNode fruta = findSuggestion(first, "FRUTA");
    assertThat(fruta).isNotNull();
    assertThat(fruta.get("reason").asText())
        .isEqualTo(today.getDayOfWeek().getValue() < 5 ? "NO_STOCK" : "LOW");
    assertThat(fruta.get("nameEs").asText()).isEqualTo("Aguacate");
    assertThat(fruta.get("unit").asText()).isEqualTo("UNIT");
    assertThat(fruta.get("quantity").decimalValue())
        .isEqualByComparingTo(today.getDayOfWeek().getValue() < 5 ? "1" : "14");
    assertThat(fruta.get("foodCatalogId").asText())
        .isEqualTo("00000000-0000-4000-8000-000000000023");

    assertThat(first.get("suggestions").findValuesAsText("group")).doesNotContain("OTROS");

    JsonNode second = getSuggestions(carlos, casa.id());
    assertThat(second.get("suggestions")).isEqualTo(first.get("suggestions"));
  }

  @Test
  void considersActiveStockAndWeeklyConsumptionToFilterSuggestions() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana", "Europe/Madrid");

    ProductResponse fruit = createProduct(ana, casa.id(), "Manzana", "UNIT", MANZANA_FOOD, null);
    InventoryItemResponse stock =
        createItem(ana, casa.id(), "INGREDIENT", fruit.id(), "30", "UNIT");
    LocalDate today = LocalDate.now(MADRID);
    boolean evaluationsOpen = today.getDayOfWeek().getValue() >= 5;

    JsonNode withStock = getSuggestions(ana, casa.id());
    if (evaluationsOpen) {
      // Sin consumos y en fin de semana la fruta sigue baja aunque haya stock: déficit completo.
      JsonNode fruta = findSuggestion(withStock, "FRUTA");
      assertThat(fruta).isNotNull();
      assertThat(fruta.get("reason").asText()).isEqualTo("LOW");
      assertThat(fruta.get("quantity").decimalValue()).isEqualByComparingTo("14");
    } else {
      assertThat(findSuggestion(withStock, "FRUTA")).isNull();
    }

    // Consumir 14 unidades cubre el objetivo semanal de FRUTA.
    postJson(
            itemsUrl(casa.id(), stock.id()) + "/consume",
            ana,
            Map.of("quantity", new BigDecimal("14")))
        .andExpect(status().isOk());
    JsonNode afterConsume = getSuggestions(ana, casa.id());
    if (evaluationsOpen) {
      assertThat(findSuggestion(afterConsume, "FRUTA")).isNull();
    } else {
      // De lunes a jueves los grupos están IN_PROGRESS; con stock activo no hay sugerencia de
      // fruta.
      assertThat(findSuggestion(afterConsume, "FRUTA")).isNull();
    }

    // Vaciar el stock deja disponibilidad en cero, pero sin déficit semanal solo pide una ración
    // si el grupo ya se evalúa; en cualquier caso un grupo sin stock con objetivo positivo aparece.
    mockMvc
        .perform(
            org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete(
                    itemsUrl(casa.id(), stock.id()))
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNoContent());
    JsonNode afterDeleteStock = getSuggestions(ana, casa.id());
    JsonNode fruta = findSuggestion(afterDeleteStock, "FRUTA");
    assertThat(fruta).isNotNull();
    assertThat(fruta.get("reason").asText()).isEqualTo("NO_STOCK");
    assertThat(fruta.get("quantity").decimalValue()).isEqualByComparingTo("1");
  }

  private JsonNode getSuggestions(UserSession session, UUID householdId) throws Exception {
    MvcResult result =
        mockMvc
            .perform(
                get(suggestionsUrl(householdId))
                    .header("Authorization", bearer(session.accessToken())))
            .andExpect(status().isOk())
            .andReturn();
    return objectMapper.readTree(result.getResponse().getContentAsString());
  }

  private String suggestionsUrl(UUID householdId) {
    return "/api/v1/households/" + householdId + "/shopping/diet-suggestions";
  }

  private HouseholdResponse createHousehold(UserSession session, String name, String timezone)
      throws Exception {
    Map<String, Object> body = new HashMap<>();
    body.put("name", name);
    body.put("timezone", timezone);
    MvcResult result =
        postJson("/api/v1/households", session, body).andExpect(status().isCreated()).andReturn();
    return parse(result, HouseholdResponse.class);
  }

  private ProductResponse createProduct(
      UserSession session,
      UUID householdId,
      String name,
      String defaultUnit,
      UUID catalogFoodId,
      String foodGroup)
      throws Exception {
    UUID productId = UUID.randomUUID();
    Map<String, Object> body = new HashMap<>();
    body.put("name", name);
    body.put("defaultUnit", defaultUnit);
    body.put("isPriority", false);
    if (catalogFoodId != null) {
      body.put("catalogFoodId", catalogFoodId);
    } else if (foodGroup != null) {
      body.put("foodGroup", foodGroup);
    }
    MvcResult result =
        putJson(productsUrl(householdId, productId), session, body)
            .andExpect(status().isOk())
            .andReturn();
    return parse(result, ProductResponse.class);
  }

  private InventoryItemResponse createItem(
      UserSession session,
      UUID householdId,
      String kind,
      UUID productId,
      String quantity,
      String unit)
      throws Exception {
    UUID itemId = UUID.randomUUID();
    Map<String, Object> body = new HashMap<>();
    body.put("kind", kind);
    body.put("quantity", new BigDecimal(quantity));
    body.put("unit", unit);
    body.put("location", "PANTRY");
    body.put("state", "SEALED");
    if (productId != null) {
      body.put("productId", productId);
    }
    MvcResult result =
        putJson(itemsUrl(householdId, itemId), session, body)
            .andExpect(status().isOk())
            .andReturn();
    return parse(result, InventoryItemResponse.class);
  }

  private static JsonNode findSuggestion(JsonNode response, String group) {
    for (JsonNode suggestion : response.get("suggestions")) {
      if (group.equals(suggestion.get("group").asText())) {
        return suggestion;
      }
    }
    return null;
  }
}
