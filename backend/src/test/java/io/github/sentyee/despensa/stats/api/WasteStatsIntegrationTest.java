package io.github.sentyee.despensa.stats.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.github.sentyee.despensa.households.api.HouseholdResponse;
import io.github.sentyee.despensa.inventory.api.InventoryItemResponse;
import io.github.sentyee.despensa.inventory.api.ProductResponse;
import io.github.sentyee.despensa.support.InventoryTestSupport;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.JsonNode;

class WasteStatsIntegrationTest extends InventoryTestSupport {

  private static final ZoneId MADRID = ZoneId.of("Europe/Madrid");
  private static final UUID MANZANA_FOOD = UUID.fromString("00000000-0000-4000-8000-000000000001");

  @Test
  void aggregatesWasteForMonthWithConfirmedPricesAndDeletedRecords() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");

    ProductResponse apple = createProduct(ana, casa.id(), "Manzana", "UNIT", MANZANA_FOOD, null);
    assertThat(apple.foodGroup()).isEqualTo("FRUTA");
    ProductResponse bread = createProduct(ana, casa.id(), "Pan de molde", "KG", null, "CEREAL");
    ProductResponse flour = createProduct(ana, casa.id(), "Harina", "G", null, "CEREAL");
    ProductResponse mystery = createProduct(ana, casa.id(), "Misterio", "KG", null, null);

    // Mercadona 02/10: manzana 1 €/ud, pan 500 g -> 5,0000 €/kg, harina 500 g -> 4,0000 €/kg.
    createConfirmedReceipt(
        ana,
        casa.id(),
        "Mercadona",
        "2025-10-02",
        "5.50",
        List.of(
            confirmLine(
                UUID.randomUUID(),
                "MANZANA",
                "1",
                "UNIT",
                "1.00",
                "1.00",
                apple.id(),
                "1",
                "UNIT",
                "2025-10-02",
                "2025-10-09"),
            confirmLine(
                UUID.randomUUID(),
                "PAN DE MOLDE",
                "500",
                "G",
                "2.50",
                "2.50",
                bread.id(),
                "0.5",
                "KG",
                "2025-10-02",
                "2025-10-09"),
            confirmLine(
                UUID.randomUUID(),
                "HARINA",
                "500",
                "G",
                "2.00",
                "2.00",
                flour.id(),
                "500",
                "G",
                "2025-10-02",
                "2026-10-02")));

    // Lidl 03/10: pan 1 kg -> 4,5000 €/kg (último precio aplicable).
    UUID lidlReceipt =
        createConfirmedReceipt(
            ana,
            casa.id(),
            "Lidl",
            "2025-10-03",
            "4.50",
            List.of(
                confirmLine(
                    UUID.randomUUID(),
                    "PAN DE MOLDE",
                    "1",
                    "KG",
                    "4.50",
                    "4.50",
                    bread.id(),
                    "1",
                    "KG",
                    "2025-10-03",
                    "2025-10-10")));

    // Borrador más barato del pan: no crea observaciones ni altera el valor estimado.
    postJson(
            receiptsUrl(casa.id()),
            ana,
            Map.of(
                "id",
                UUID.randomUUID(),
                "rawText",
                "LIDL\n2025-10-05\nPAN DE MOLDE 1 KG 1,00 €\nTOTAL 1,00 €"))
        .andExpect(status().isOk());

    InventoryItemResponse appleItem =
        createItem(ana, casa.id(), "INGREDIENT", apple.id(), "3", "UNIT");
    consume(ana, casa.id(), appleItem.id(), "2");
    discard(ana, casa.id(), appleItem.id(), "1", "mala");

    InventoryItemResponse breadItem =
        createItem(ana, casa.id(), "INGREDIENT", bread.id(), "2", "KG");
    consume(ana, casa.id(), breadItem.id(), "0.5");
    discard(ana, casa.id(), breadItem.id(), "0.25", "duro");

    InventoryItemResponse flourItem =
        createItem(ana, casa.id(), "INGREDIENT", flour.id(), "1000", "G");
    consume(ana, casa.id(), flourItem.id(), "250");

    InventoryItemResponse mysteryItem =
        createItem(ana, casa.id(), "INGREDIENT", mystery.id(), "2", "KG");
    consume(ana, casa.id(), mysteryItem.id(), "1");
    discard(ana, casa.id(), mysteryItem.id(), "0.5", "raro");

    InventoryItemResponse dish = createItem(ana, casa.id(), "PREPARED_DISH", null, "3", "UNIT");
    consume(ana, casa.id(), dish.id(), "1");
    discard(ana, casa.id(), dish.id(), "1.5", "sobra");

    // Todos los consumos/descartes ocurren el 10/10/2025 en la zona del hogar.
    Instant inMonth = Instant.parse("2025-10-10T12:00:00Z");
    for (UUID itemId :
        List.of(appleItem.id(), breadItem.id(), flourItem.id(), mysteryItem.id(), dish.id())) {
      for (UUID movementId : movementIds(itemId, "CONSUME")) {
        moveMovement(movementId, inMonth);
      }
      for (UUID movementId : movementIds(itemId, "DISCARD")) {
        moveMovement(movementId, inMonth);
      }
    }

    // El ticket creó su propio lote activo del producto; se borra para poder eliminar el producto.
    UUID receiptAppleLot =
        UUID.fromString(
            jdbcTemplate.queryForObject(
                "select id::text from inventory_items"
                    + " where product_id = ? and id <> ? and deleted_at is null",
                String.class,
                apple.id(),
                appleItem.id()));
    mockMvc
        .perform(
            delete(itemsUrl(casa.id(), receiptAppleLot))
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNoContent());

    // Al agotar el lote de manzana se borra lógicamente y el producto también puede eliminarse.
    mockMvc
        .perform(
            delete(productsUrl(casa.id(), apple.id()))
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNoContent());
    assertThat(productDeletedInDb(apple.id())).isTrue();

    JsonNode stats = getTree(statsUrl(casa.id()) + "?from=2025-10-01&to=2025-10-31", ana);

    assertThat(stats.get("from").asText()).isEqualTo("2025-10-01");
    assertThat(stats.get("to").asText()).isEqualTo("2025-10-31");
    assertThat(stats.get("consumedMovements").asInt()).isEqualTo(5);
    assertThat(stats.get("discardedMovements").asInt()).isEqualTo(4);

    assertThat(stats.get("byUnit")).hasSize(3);
    JsonNode grams = stats.get("byUnit").get(0);
    assertThat(grams.get("unit").asText()).isEqualTo("G");
    assertDecimal(grams, "consumedQuantity", "250.000");
    assertDecimal(grams, "discardedQuantity", "0.000");
    JsonNode kilos = stats.get("byUnit").get(1);
    assertThat(kilos.get("unit").asText()).isEqualTo("KG");
    assertDecimal(kilos, "consumedQuantity", "1.500");
    assertDecimal(kilos, "discardedQuantity", "0.750");
    JsonNode units = stats.get("byUnit").get(2);
    assertThat(units.get("unit").asText()).isEqualTo("UNIT");
    assertDecimal(units, "consumedQuantity", "3.000");
    assertDecimal(units, "discardedQuantity", "2.500");

    JsonNode estimated = stats.get("estimatedValue");
    assertDecimal(estimated, "consumed", "5.25");
    assertDecimal(estimated, "discarded", "2.13");
    assertDecimal(estimated, "wasteRate", "0.2886");
    assertThat(estimated.get("unpricedConsumedMovements").asInt()).isEqualTo(2);
    assertThat(estimated.get("unpricedDiscardedMovements").asInt()).isEqualTo(2);

    assertThat(stats.get("byGroup")).hasSize(4);
    assertThat(stats.get("byGroup").get(0).get("group").asText()).isEqualTo("FRUTA");
    assertThat(stats.get("byGroup").get(0).get("consumedMovements").asInt()).isEqualTo(1);
    assertThat(stats.get("byGroup").get(0).get("discardedMovements").asInt()).isEqualTo(1);
    assertDecimal(stats.get("byGroup").get(0), "consumedValue", "2.00");
    assertDecimal(stats.get("byGroup").get(0), "discardedValue", "1.00");
    JsonNode cereal = stats.get("byGroup").get(1);
    assertThat(cereal.get("group").asText()).isEqualTo("CEREAL");
    assertThat(cereal.get("consumedMovements").asInt()).isEqualTo(2);
    assertThat(cereal.get("discardedMovements").asInt()).isEqualTo(1);
    assertDecimal(cereal, "consumedValue", "3.25");
    assertDecimal(cereal, "discardedValue", "1.13");
    assertThat(stats.get("byGroup").get(2).get("group").asText()).isEqualTo("PLATO_PREPARADO");
    assertDecimal(stats.get("byGroup").get(2), "consumedValue", "0.00");
    assertThat(stats.get("byGroup").get(3).get("group").asText()).isEqualTo("SIN_CLASIFICAR");
    assertDecimal(stats.get("byGroup").get(3), "discardedValue", "0.00");

    assertThat(stats.get("topDiscarded")).hasSize(4);
    JsonNode topBread = stats.get("topDiscarded").get(0);
    assertThat(topBread.get("productId").asText()).isEqualTo(bread.id().toString());
    assertThat(topBread.get("name").asText()).isEqualTo("Pan de molde");
    assertThat(topBread.get("group").asText()).isEqualTo("CEREAL");
    assertThat(topBread.get("unit").asText()).isEqualTo("KG");
    assertDecimal(topBread, "discardedQuantity", "0.250");
    assertDecimal(topBread, "estimatedValue", "1.13");
    JsonNode topApple = stats.get("topDiscarded").get(1);
    // Producto y lote borrados lógicamente siguen conservando nombre, grupo y valor.
    assertThat(topApple.get("productId").asText()).isEqualTo(apple.id().toString());
    assertThat(topApple.get("name").asText()).isEqualTo("Manzana");
    assertThat(topApple.get("group").asText()).isEqualTo("FRUTA");
    assertDecimal(topApple, "estimatedValue", "1.00");
    JsonNode topDish = stats.get("topDiscarded").get(2);
    assertThat(topDish.get("productId").isNull()).isTrue();
    assertThat(topDish.get("name").isNull()).isTrue();
    assertThat(topDish.get("group").asText()).isEqualTo("PLATO_PREPARADO");
    assertThat(topDish.get("unit").asText()).isEqualTo("UNIT");
    assertDecimal(topDish, "discardedQuantity", "1.500");
    assertThat(topDish.get("estimatedValue").isNull()).isTrue();
    JsonNode topMystery = stats.get("topDiscarded").get(3);
    assertThat(topMystery.get("productId").asText()).isEqualTo(mystery.id().toString());
    assertThat(topMystery.get("group").asText()).isEqualTo("SIN_CLASIFICAR");
    assertThat(topMystery.get("estimatedValue").isNull()).isTrue();

    // Borrar el ticket de Lidl elimina su observación: el pan vuelve al precio de Mercadona.
    mockMvc
        .perform(
            delete(receiptsUrl(casa.id()) + "/" + lidlReceipt)
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNoContent());
    JsonNode afterDelete = getTree(statsUrl(casa.id()) + "?from=2025-10-01&to=2025-10-31", ana);
    assertDecimal(afterDelete.get("estimatedValue"), "consumed", "5.50");
    assertDecimal(afterDelete.get("estimatedValue"), "discarded", "2.25");
    assertDecimal(afterDelete.get("estimatedValue"), "wasteRate", "0.2903");
    assertDecimal(afterDelete.get("topDiscarded").get(0), "estimatedValue", "1.25");
  }

  @Test
  void validatesRangeSecurityDefaultMonthAndTimezoneBoundaries() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");
    UserSession carlos = registerUser();
    addMember(ana, casa.id(), carlos);
    UserSession beto = registerUser();
    HouseholdResponse otraCasa = createHousehold(beto, "Casa de Beto");

    // Sesión obligatoria; cualquier miembro puede consultar; hogar ajeno o no-miembro 404.
    mockMvc.perform(get(statsUrl(casa.id()))).andExpect(status().isUnauthorized());
    mockMvc
        .perform(get(statsUrl(otraCasa.id())).header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNotFound());
    mockMvc
        .perform(get(statsUrl(casa.id())).header("Authorization", bearer(beto.accessToken())))
        .andExpect(status().isNotFound());
    mockMvc
        .perform(get(statsUrl(casa.id())).header("Authorization", bearer(carlos.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.consumedMovements").value(0))
        .andExpect(jsonPath("$.estimatedValue.consumed").value(0.0))
        .andExpect(jsonPath("$.estimatedValue.discarded").value(0.0))
        .andExpect(jsonPath("$.estimatedValue.wasteRate").isEmpty())
        .andExpect(jsonPath("$.byUnit").isEmpty())
        .andExpect(jsonPath("$.byGroup").isEmpty())
        .andExpect(jsonPath("$.topDiscarded").isEmpty());

    expectBadRange(
        statsUrl(casa.id()) + "?from=2025-10-01",
        ana,
        "en",
        "The waste statistics date range is not valid");
    expectBadRange(
        statsUrl(casa.id()) + "?to=2025-10-31",
        ana,
        "es",
        "El rango de fechas de las estadísticas de desperdicio no es válido");
    expectBadRange(
        statsUrl(casa.id()) + "?from=2025-02-30&to=2025-03-01",
        ana,
        "en",
        "The waste statistics date range is not valid");
    expectBadRange(
        statsUrl(casa.id()) + "?from=2025-10-02&to=2025-10-01",
        ana,
        "en",
        "The waste statistics date range is not valid");
    // 367 días inclusivos (2025-01-01..2026-01-02) no son válidos; 366 sí.
    expectBadRange(
        statsUrl(casa.id()) + "?from=2025-01-01&to=2026-01-02",
        ana,
        "en",
        "The waste statistics date range is not valid");
    mockMvc
        .perform(
            get(statsUrl(casa.id()) + "?from=2025-01-01&to=2026-01-01")
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isOk());

    // Sin parámetros: mes natural actual en la zona horaria del hogar.
    JsonNode current = getTree(statsUrl(casa.id()), ana);
    YearMonth currentMonth = YearMonth.from(LocalDate.now(MADRID));
    assertThat(current.get("from").asText()).isEqualTo(currentMonth.atDay(1).toString());
    assertThat(current.get("to").asText()).isEqualTo(currentMonth.atEndOfMonth().toString());

    // Límites locales en otra zona horaria: 00:30 del día inicial entra y 23:30 del día anterior
    // no.
    ZoneId kiritimati = ZoneId.of("Pacific/Kiritimati");
    HouseholdResponse kiriHouse = createHousehold(ana, "Casa Kiritimati", kiritimati.getId());
    ProductResponse fruit = createProduct(ana, kiriHouse.id(), "Fruta", "UNIT", null, "FRUTA");
    InventoryItemResponse item =
        createItem(ana, kiriHouse.id(), "INGREDIENT", fruit.id(), "10", "UNIT");
    consume(ana, kiriHouse.id(), item.id(), "1");
    consume(ana, kiriHouse.id(), item.id(), "1");
    List<UUID> consumeIds = movementIds(item.id(), "CONSUME");
    assertThat(consumeIds).hasSize(2);
    moveMovement(
        consumeIds.get(0), LocalDate.of(2025, 10, 1).atTime(0, 30).atZone(kiritimati).toInstant());
    moveMovement(
        consumeIds.get(1), LocalDate.of(2025, 9, 30).atTime(23, 30).atZone(kiritimati).toInstant());

    JsonNode inside = getTree(statsUrl(kiriHouse.id()) + "?from=2025-10-01&to=2025-10-01", ana);
    assertThat(inside.get("consumedMovements").asInt()).isEqualTo(1);
    assertDecimal(inside.get("byUnit").get(0), "consumedQuantity", "1.000");
    JsonNode outside = getTree(statsUrl(kiriHouse.id()) + "?from=2025-09-30&to=2025-09-30", ana);
    assertThat(outside.get("consumedMovements").asInt()).isEqualTo(1);
    assertDecimal(outside.get("byUnit").get(0), "consumedQuantity", "1.000");
  }

  private void expectBadRange(String url, UserSession session, String language, String detail)
      throws Exception {
    mockMvc
        .perform(
            get(url)
                .header("Authorization", bearer(session.accessToken()))
                .header("Accept-Language", language))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("error.invalid.stats.range"))
        .andExpect(jsonPath("$.detail").value(detail));
  }

  private boolean productDeletedInDb(UUID productId) {
    return jdbcTemplate
        .queryForObject(
            "select deleted_at is not null from products where id = ?", Boolean.class, productId)
        .equals(Boolean.TRUE);
  }

  private static void assertDecimal(JsonNode node, String field, String expected) {
    assertThat(node.get(field).decimalValue()).isEqualByComparingTo(expected);
  }

  private String statsUrl(UUID householdId) {
    return "/api/v1/households/" + householdId + "/stats/waste";
  }

  private String receiptsUrl(UUID householdId) {
    return "/api/v1/households/" + householdId + "/receipts";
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

  private UUID createConfirmedReceipt(
      UserSession session,
      UUID householdId,
      String storeName,
      String purchasedAt,
      String total,
      List<Map<String, Object>> lines)
      throws Exception {
    UUID receiptId = UUID.randomUUID();
    Map<String, Object> createBody = new LinkedHashMap<>();
    createBody.put("id", receiptId);
    createBody.put("rawText", storeName.toUpperCase() + "\nTOTAL " + total);
    postJson(receiptsUrl(householdId), session, createBody).andExpect(status().isOk());

    Map<String, Object> confirmBody = new LinkedHashMap<>();
    confirmBody.put("storeName", storeName);
    confirmBody.put("purchasedAt", purchasedAt);
    confirmBody.put("total", new BigDecimal(total));
    confirmBody.put("lines", lines);
    postJson(receiptsUrl(householdId) + "/" + receiptId + "/confirm", session, confirmBody)
        .andExpect(status().isOk());
    return receiptId;
  }

  private Map<String, Object> confirmLine(
      UUID lineId,
      String parsedName,
      String quantity,
      String unit,
      String unitPrice,
      String totalPrice,
      UUID productId,
      String lotQuantity,
      String lotUnit,
      String purchasedOn,
      String expiresOn) {
    Map<String, Object> product = new LinkedHashMap<>();
    product.put("productId", productId);

    Map<String, Object> lot = new LinkedHashMap<>();
    lot.put("id", UUID.randomUUID());
    lot.put("location", "PANTRY");
    lot.put("state", "SEALED");
    lot.put("purchasedOn", purchasedOn);
    lot.put("expiresOn", expiresOn);
    lot.put("expirySource", "RULE");
    lot.put("quantity", new BigDecimal(lotQuantity));
    lot.put("unit", lotUnit);
    lot.put("movementId", UUID.randomUUID());

    Map<String, Object> line = new LinkedHashMap<>();
    line.put("id", lineId);
    line.put("parsedName", parsedName);
    line.put("quantity", new BigDecimal(quantity));
    line.put("unit", unit);
    if (unitPrice != null) {
      line.put("unitPrice", new BigDecimal(unitPrice));
    }
    line.put("totalPrice", new BigDecimal(totalPrice));
    line.put("product", product);
    line.put("lot", lot);
    return line;
  }
}
