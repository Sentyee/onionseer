package io.github.sentyee.despensa.nutrition.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import io.github.sentyee.despensa.households.api.HouseholdResponse;
import io.github.sentyee.despensa.inventory.api.InventoryItemResponse;
import io.github.sentyee.despensa.inventory.api.ProductResponse;
import io.github.sentyee.despensa.support.InventoryTestSupport;
import java.math.BigDecimal;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.temporal.TemporalAdjusters;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

class NutritionBalanceIntegrationTest extends InventoryTestSupport {

  private static final ZoneId MADRID = ZoneId.of("Europe/Madrid");
  private static final UUID MANZANA_FOOD = UUID.fromString("00000000-0000-4000-8000-000000000001");

  @Test
  void aggregatesCompletedWeekWithGroupsFallbackUnclassifiedPreparedDishesAndDiscardExcluded()
      throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");
    LocalDate today = LocalDate.now(MADRID);
    LocalDate weekStart =
        today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).minusWeeks(1);
    LocalDate weekEnd = weekStart.plusDays(6);

    ProductResponse fruit = createProduct(ana, casa.id(), "Manzana", "UNIT", MANZANA_FOOD, null);
    assertThat(fruit.foodGroup()).isEqualTo("FRUTA");
    InventoryItemResponse fruitItem =
        createItem(ana, casa.id(), "INGREDIENT", fruit.id(), "20", "UNIT", null);
    consume(ana, casa.id(), fruitItem.id(), "1");
    discard(ana, casa.id(), fruitItem.id(), "3", "mala");

    ProductResponse vegetable =
        createProduct(ana, casa.id(), "Verdura fresca", "G", null, "VERDURA");
    InventoryItemResponse vegetableItem =
        createItem(ana, casa.id(), "INGREDIENT", vegetable.id(), "5000", "G", null);
    consume(ana, casa.id(), vegetableItem.id(), "3150");

    ProductResponse protein = createProduct(ana, casa.id(), "Pollo", "G", null, "PROTEINA");
    InventoryItemResponse proteinItem =
        createItem(ana, casa.id(), "INGREDIENT", protein.id(), "1000", "G", null);
    consume(ana, casa.id(), proteinItem.id(), "800");

    ProductResponse unknown = createProduct(ana, casa.id(), "Misterio", "G", null, null);
    InventoryItemResponse unknownItem =
        createItem(ana, casa.id(), "INGREDIENT", unknown.id(), "500", "G", null);
    consume(ana, casa.id(), unknownItem.id(), "250");

    InventoryItemResponse dish = createItem(ana, casa.id(), "PREPARED_DISH", null, "4", "UNIT", 4);
    consume(ana, casa.id(), dish.id(), "1");

    for (UUID itemId :
        List.of(
            fruitItem.id(), vegetableItem.id(), proteinItem.id(), unknownItem.id(), dish.id())) {
      placeMovementsInHistoricalWeek(itemId, weekStart, MADRID);
    }

    JsonNode balance = getBalance(ana, casa.id(), weekStart.toString());
    assertThat(balance.get("weekStart").asText()).isEqualTo(weekStart.toString());
    assertThat(balance.get("weekEnd").asText()).isEqualTo(weekEnd.toString());
    assertThat(balance.get("inProgress").asBoolean()).isFalse();
    assertThat(balance.get("elapsedDays").asInt()).isEqualTo(7);
    assertThat(balance.get("groups")).hasSize(9);
    assertDecimal(balance, "unclassifiedRations", "2.5");

    JsonNode fruitGroup = group(balance, "FRUTA");
    assertDecimal(fruitGroup, "rations", "1");
    assertDecimal(fruitGroup, "targetRations", "14");
    assertThat(fruitGroup.get("status").asText()).isEqualTo("LOW");

    JsonNode vegetableGroup = group(balance, "VERDURA");
    assertDecimal(vegetableGroup, "rations", "21");
    assertDecimal(vegetableGroup, "targetRations", "21");
    assertThat(vegetableGroup.get("status").asText()).isEqualTo("BALANCED");

    JsonNode proteinGroup = group(balance, "PROTEINA");
    assertDecimal(proteinGroup, "rations", "8");
    assertDecimal(proteinGroup, "targetRations", "7");
    assertThat(proteinGroup.get("status").asText()).isEqualTo("HIGH");

    JsonNode cerealGroup = group(balance, "CEREAL");
    assertDecimal(cerealGroup, "rations", "0");
    assertThat(cerealGroup.get("status").asText()).isEqualTo("LOW");

    JsonNode dishGroup = group(balance, "PLATO_PREPARADO");
    assertDecimal(dishGroup, "rations", "1");
    assertThat(dishGroup.get("status").asText()).isEqualTo("LOW");

    JsonNode otrosGroup = group(balance, "OTROS");
    assertDecimal(otrosGroup, "rations", "0");
    assertDecimal(otrosGroup, "targetRations", "0");
    assertThat(otrosGroup.get("status").asText()).isEqualTo("BALANCED");
  }

  @Test
  void validatesPeriodSecurityMembershipAndCurrentWeekStatus() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");
    LocalDate today = LocalDate.now(MADRID);
    LocalDate currentWeekStart = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));

    mockMvc.perform(get(balanceUrl(casa.id()))).andExpect(status().isUnauthorized());

    UserSession beto = registerUser();
    HouseholdResponse otraCasa = createHousehold(beto, "Casa de Beto");
    mockMvc
        .perform(get(balanceUrl(otraCasa.id())).header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNotFound());

    UserSession carlos = registerUser();
    addMember(ana, casa.id(), carlos);
    mockMvc
        .perform(get(balanceUrl(casa.id())).header("Authorization", bearer(carlos.accessToken())))
        .andExpect(status().isOk());

    expectBadPeriod(casa.id(), ana, currentWeekStart.plusDays(1).toString(), "en", null);
    expectBadPeriod(casa.id(), ana, currentWeekStart.plusWeeks(1).toString(), "en", null);
    expectBadPeriod(casa.id(), ana, currentWeekStart.minusWeeks(5).toString(), "en", null);
    expectBadPeriod(casa.id(), ana, "2026-02-30", "en", null);
    expectBadPeriod(casa.id(), ana, "no-es-fecha", "es", null);

    JsonNode oldestAllowed = getBalance(ana, casa.id(), currentWeekStart.minusWeeks(4).toString());
    assertThat(oldestAllowed.get("weekStart").asText())
        .isEqualTo(currentWeekStart.minusWeeks(4).toString());

    JsonNode current = getBalance(ana, casa.id(), null);
    assertThat(current.get("weekStart").asText()).isEqualTo(currentWeekStart.toString());
    assertThat(current.get("weekEnd").asText()).isEqualTo(currentWeekStart.plusDays(6).toString());
    assertThat(current.get("inProgress").asBoolean()).isTrue();
    assertThat(current.get("elapsedDays").asInt()).isEqualTo(today.getDayOfWeek().getValue());
    assertDecimal(current, "unclassifiedRations", "0");
    if (today.getDayOfWeek().getValue() < 5) {
      for (JsonNode group : current.get("groups")) {
        assertThat(group.get("status").asText()).isEqualTo("IN_PROGRESS");
        assertThat(group.get("targetRations").decimalValue())
            .isEqualByComparingTo(
                group.get("group").asText().equals("OTROS")
                    ? "0"
                    : targetFor(group.get("group").asText()));
      }
    } else {
      assertThat(group(current, "FRUTA").get("status").asText()).isEqualTo("LOW");
      assertThat(group(current, "OTROS").get("status").asText()).isEqualTo("BALANCED");
    }
  }

  @Test
  void respectsHouseholdTimezoneForWeekBoundaries() throws Exception {
    UserSession ana = registerUser();
    ZoneId zone = ZoneId.of("Pacific/Kiritimati");
    HouseholdResponse casa = createHousehold(ana, "Casa Kiritimati", zone.getId());
    LocalDate today = LocalDate.now(zone);
    LocalDate weekStart =
        today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).minusWeeks(1);
    LocalDate weekEnd = weekStart.plusDays(6);

    ProductResponse fruit = createProduct(ana, casa.id(), "Fruta", "UNIT", null, "FRUTA");
    InventoryItemResponse item =
        createItem(ana, casa.id(), "INGREDIENT", fruit.id(), "10", "UNIT", null);
    consume(ana, casa.id(), item.id(), "1");
    consume(ana, casa.id(), item.id(), "1");
    consume(ana, casa.id(), item.id(), "1");
    List<UUID> consumeIds = movementIds(item.id(), "CONSUME");
    assertThat(consumeIds).hasSize(3);

    moveMovement(
        movementIds(item.id(), "ADD").getFirst(),
        weekStart.minusDays(2).atTime(12, 0).atZone(zone).toInstant());
    // Lunes 00:30 local: dentro.
    moveMovement(consumeIds.get(0), weekStart.atTime(0, 30).atZone(zone).toInstant());
    // Domingo anterior 23:30 local: fuera.
    moveMovement(consumeIds.get(1), weekStart.minusDays(1).atTime(23, 30).atZone(zone).toInstant());
    // Domingo 23:30 local: dentro.
    moveMovement(consumeIds.get(2), weekEnd.atTime(23, 30).atZone(zone).toInstant());

    JsonNode balance = getBalance(ana, casa.id(), weekStart.toString());
    assertThat(balance.get("weekStart").asText()).isEqualTo(weekStart.toString());
    assertDecimal(group(balance, "FRUTA"), "rations", "2");
  }

  private void expectBadPeriod(
      UUID householdId, UserSession session, String weekStart, String language, String detail)
      throws Exception {
    var request =
        get(balanceUrl(householdId) + "?weekStart=" + weekStart)
            .header("Authorization", bearer(session.accessToken()))
            .header("Accept-Language", language);
    var actions = mockMvc.perform(request).andExpect(status().isBadRequest());
    if ("en".equals(language)) {
      actions.andExpect(
          jsonPath("$.detail")
              .value(
                  "The nutrition period must be a Monday-Sunday calendar week between the current week and 4 weeks ago"));
    } else {
      actions.andExpect(
          jsonPath("$.detail")
              .value(
                  "El periodo nutricional debe ser una semana natural lunes-domingo entre la semana actual y 4 semanas atrás"));
    }
    if (detail != null) {
      actions.andExpect(jsonPath("$.detail").value(detail));
    }
  }

  private static String targetFor(String group) {
    return switch (group) {
      case "FRUTA" -> "14";
      case "VERDURA" -> "21";
      case "PROTEINA" -> "7";
      case "CEREAL" -> "14";
      case "LEGUMBRE" -> "4";
      case "LACTEO" -> "7";
      case "GRASA" -> "7";
      case "PLATO_PREPARADO" -> "3";
      case "OTROS" -> "0";
      default -> throw new IllegalArgumentException("unknown group " + group);
    };
  }

  private JsonNode getBalance(UserSession session, UUID householdId, String weekStart)
      throws Exception {
    String url = balanceUrl(householdId);
    if (weekStart != null) {
      url += "?weekStart=" + weekStart;
    }
    return getTree(url, session);
  }

  private String balanceUrl(UUID householdId) {
    return "/api/v1/households/" + householdId + "/nutrition/balance";
  }

  private HouseholdResponse createHousehold(UserSession session, String name, String timezone)
      throws Exception {
    MvcResult result =
        mockMvc
            .perform(
                post("/api/v1/households")
                    .header("Authorization", bearer(session.accessToken()))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        objectMapper.writeValueAsString(
                            Map.of("name", name, "timezone", timezone))))
            .andExpect(status().isCreated())
            .andReturn();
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
      String unit,
      Integer portions)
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
    if (portions != null) {
      body.put("portions", portions);
    }
    MvcResult result =
        putJson(itemsUrl(householdId, itemId), session, body)
            .andExpect(status().isOk())
            .andReturn();
    return parse(result, InventoryItemResponse.class);
  }

  private void consume(UserSession session, UUID householdId, UUID itemId, String quantity)
      throws Exception {
    postJson(
            itemsUrl(householdId, itemId) + "/consume",
            session,
            Map.of("quantity", new BigDecimal(quantity)))
        .andExpect(status().isOk());
  }

  private void discard(
      UserSession session, UUID householdId, UUID itemId, String quantity, String reason)
      throws Exception {
    postJson(
            itemsUrl(householdId, itemId) + "/discard",
            session,
            Map.of("quantity", new BigDecimal(quantity), "reason", reason))
        .andExpect(status().isOk());
  }

  private void placeMovementsInHistoricalWeek(UUID itemId, LocalDate weekStart, ZoneId zone) {
    List<UUID> addIds = movementIds(itemId, "ADD");
    for (UUID id : addIds) {
      moveMovement(id, weekStart.minusDays(2).atTime(12, 0).atZone(zone).toInstant());
    }
    Instant consumeAt = weekStart.atTime(12, 0).atZone(zone).toInstant();
    for (UUID id : movementIds(itemId, "CONSUME")) {
      moveMovement(id, consumeAt);
    }
    for (UUID id : movementIds(itemId, "DISCARD")) {
      moveMovement(id, consumeAt);
    }
  }

  private List<UUID> movementIds(UUID itemId, String type) {
    return jdbcTemplate
        .queryForList(
            "select id::text from inventory_movements"
                + " where item_id = ? and type = ? order by created_at asc, id asc",
            String.class,
            itemId,
            type)
        .stream()
        .map(UUID::fromString)
        .toList();
  }

  private void moveMovement(UUID movementId, Instant instant) {
    jdbcTemplate.update(
        "update inventory_movements set created_at = ? where id = ?",
        OffsetDateTime.ofInstant(instant, ZoneOffset.UTC),
        movementId);
  }

  private static JsonNode group(JsonNode balance, String name) {
    for (JsonNode group : balance.get("groups")) {
      if (name.equals(group.get("group").asText())) {
        return group;
      }
    }
    throw new AssertionError("No existe el grupo " + name);
  }

  private static void assertDecimal(JsonNode node, String field, String expected) {
    assertThat(node.get(field).decimalValue()).isEqualByComparingTo(expected);
  }
}
