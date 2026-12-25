package io.github.sentyee.despensa.prices.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import io.github.sentyee.despensa.households.api.HouseholdResponse;
import io.github.sentyee.despensa.inventory.api.ProductResponse;
import io.github.sentyee.despensa.support.InventoryTestSupport;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MvcResult;

class PriceIntegrationTest extends InventoryTestSupport {

  private static final ZoneId MADRID = ZoneId.of("Europe/Madrid");
  private static final UUID MANZANA_FOOD = UUID.fromString("00000000-0000-4000-8000-000000000001");

  @Test
  void comparesProductAcrossStoresBuildsHistoryAndMonthlySpending() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");
    ProductResponse bread = createProduct(ana, casa.id(), "Pan de molde", "KG", null, "CEREAL");

    // 500 g a 2,50 EUR => 5,0000 EUR/kg en Mercadona el 02/10.
    UUID draftLine1 = UUID.randomUUID();
    createConfirmedReceipt(
        ana,
        casa.id(),
        "Mercadona",
        "2025-10-02",
        "2.50",
        List.of(
            confirmLine(
                draftLine1,
                "PAN DE MOLDE",
                "500",
                "G",
                null,
                "2.50",
                bread.id(),
                "0.5",
                "KG",
                "2025-10-02",
                "2025-10-09")));

    // 1 kg a 4,50 EUR => 4,5000 EUR/kg en Lidl el 03/10 (más barata).
    UUID draftLine2 = UUID.randomUUID();
    UUID receipt2 =
        createConfirmedReceipt(
            ana,
            casa.id(),
            "Lidl",
            "2025-10-03",
            "4.50",
            List.of(
                confirmLine(
                    draftLine2,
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

    // Ticket de septiembre: fuera del gasto de octubre.
    createConfirmedReceipt(
        ana,
        casa.id(),
        "Lidl",
        "2025-09-30",
        "9.99",
        List.of(
            confirmLine(
                UUID.randomUUID(),
                "PAN DE MOLDE",
                "1",
                "KG",
                "9.99",
                "9.99",
                bread.id(),
                "1",
                "KG",
                "2025-09-30",
                "2025-10-07")));

    String historyUrl = pricesUrl(casa.id()) + "/products/" + bread.id() + "/history";
    JsonNode history = getTree(historyUrl, ana);
    assertThat(history.get("productId").asText()).isEqualTo(bread.id().toString());
    assertThat(history.get("productName").asText()).isEqualTo("Pan de molde");
    assertThat(history.get("foodGroup").asText()).isEqualTo("CEREAL");
    assertThat(history.get("from").isNull()).isTrue();
    assertThat(history.get("to").isNull()).isTrue();
    assertThat(history.get("observations")).hasSize(3);

    JsonNode newest = history.get("observations").get(0);
    assertThat(newest.get("receiptLineId").asText()).isEqualTo(draftLine2.toString());
    assertThat(newest.get("storeName").asText()).isEqualTo("Lidl");
    assertThat(newest.get("observedOn").asText()).isEqualTo("2025-10-03");
    assertThat(newest.get("normalizedPrice").decimalValue()).isEqualByComparingTo("4.5000");
    assertThat(newest.get("unitPrice").decimalValue()).isEqualByComparingTo("4.50");
    assertThat(newest.get("baseUnit").asText()).isEqualTo("KG");

    JsonNode mercadona = history.get("observations").get(1);
    assertThat(mercadona.get("storeName").asText()).isEqualTo("Mercadona");
    assertThat(mercadona.get("observedOn").asText()).isEqualTo("2025-10-02");
    assertThat(mercadona.get("normalizedPrice").decimalValue()).isEqualByComparingTo("5.0000");

    JsonNode octoberHistory = getTree(historyUrl + "?from=2025-10-01&to=2025-10-31", ana);
    assertThat(octoberHistory.get("from").asText()).isEqualTo("2025-10-01");
    assertThat(octoberHistory.get("to").asText()).isEqualTo("2025-10-31");
    assertThat(octoberHistory.get("observations")).hasSize(2);

    String comparisonUrl = pricesUrl(casa.id()) + "/products/" + bread.id() + "/comparison";
    JsonNode comparison = getTree(comparisonUrl + "?from=2025-10-01&to=2025-10-31", ana);
    assertThat(comparison.get("foodGroup").asText()).isEqualTo("CEREAL");
    assertThat(comparison.get("groups")).hasSize(1);
    JsonNode kgGroup = comparison.get("groups").get(0);
    assertThat(kgGroup.get("baseUnit").asText()).isEqualTo("KG");
    assertThat(kgGroup.get("cheapestNormalizedPrice").decimalValue())
        .isEqualByComparingTo("4.5000");
    assertThat(kgGroup.get("stores")).hasSize(2);

    JsonNode cheapestStore = kgGroup.get("stores").get(0);
    assertThat(cheapestStore.get("storeName").asText()).isEqualTo("Lidl");
    assertThat(cheapestStore.get("latestNormalizedPrice").decimalValue())
        .isEqualByComparingTo("4.5000");
    assertThat(cheapestStore.get("latestObservedOn").asText()).isEqualTo("2025-10-03");
    assertThat(cheapestStore.get("averageNormalizedPrice").decimalValue())
        .isEqualByComparingTo("4.5000");
    assertThat(cheapestStore.get("observationCount").asInt()).isEqualTo(1);
    assertThat(cheapestStore.get("cheapest").asBoolean()).isTrue();

    JsonNode expensiveStore = kgGroup.get("stores").get(1);
    assertThat(expensiveStore.get("storeName").asText()).isEqualTo("Mercadona");
    assertThat(expensiveStore.get("latestNormalizedPrice").decimalValue())
        .isEqualByComparingTo("5.0000");
    assertThat(expensiveStore.get("cheapest").asBoolean()).isFalse();

    JsonNode spending = getTree(pricesUrl(casa.id()) + "/spending?month=2025-10", ana);
    assertThat(spending.get("month").asText()).isEqualTo("2025-10");
    assertThat(spending.get("from").asText()).isEqualTo("2025-10-01");
    assertThat(spending.get("to").asText()).isEqualTo("2025-10-31");
    assertThat(spending.get("total").decimalValue()).isEqualByComparingTo("7.00");
    assertThat(spending.get("lineCount").asInt()).isEqualTo(2);
    assertThat(spending.get("byStore")).hasSize(2);
    assertThat(spending.get("byStore").get(0).get("storeName").asText()).isEqualTo("Lidl");
    assertThat(spending.get("byStore").get(0).get("total").decimalValue())
        .isEqualByComparingTo("4.50");
    assertThat(spending.get("byStore").get(1).get("storeName").asText()).isEqualTo("Mercadona");
    assertThat(spending.get("byStore").get(1).get("total").decimalValue())
        .isEqualByComparingTo("2.50");
    assertThat(spending.get("byGroup")).hasSize(1);
    assertThat(spending.get("byGroup").get(0).get("group").asText()).isEqualTo("CEREAL");
    assertThat(spending.get("byGroup").get(0).get("total").decimalValue())
        .isEqualByComparingTo("7.00");

    // Borrar un ticket confirmado elimina sus observaciones del historial y del gasto.
    mockMvc
        .perform(
            delete(receiptsUrl(casa.id(), receipt2))
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNoContent());
    JsonNode afterDelete = getTree(pricesUrl(casa.id()) + "/spending?month=2025-10", ana);
    assertThat(afterDelete.get("total").decimalValue()).isEqualByComparingTo("2.50");
    assertThat(afterDelete.get("lineCount").asInt()).isEqualTo(1);
    assertThat(afterDelete.get("byStore")).hasSize(1);
    assertThat(afterDelete.get("byStore").get(0).get("storeName").asText()).isEqualTo("Mercadona");
    JsonNode comparisonAfterDelete = getTree(comparisonUrl + "?from=2025-10-01&to=2025-10-31", ana);
    assertThat(comparisonAfterDelete.get("groups")).hasSize(1);
    JsonNode remainingStore = comparisonAfterDelete.get("groups").get(0).get("stores").get(0);
    assertThat(remainingStore.get("storeName").asText()).isEqualTo("Mercadona");
    assertThat(remainingStore.get("cheapest").asBoolean()).isTrue();
  }

  @Test
  void validatesRangeMonthPermissionsAndEmptyOrForeignResources() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");
    UserSession beto = registerUser();
    HouseholdResponse otraCasa = createHousehold(beto, "Casa de Beto");
    UserSession carlos = registerUser();
    addMember(ana, casa.id(), carlos);

    ProductResponse apple = createProduct(ana, casa.id(), "Manzana", "UNIT", MANZANA_FOOD, null);
    assertThat(apple.foodGroup()).isEqualTo("FRUTA");
    ProductResponse foreignProduct =
        createProduct(beto, otraCasa.id(), "Producto ajeno", "UNIT", null, "OTROS");

    String productUrl = pricesUrl(casa.id()) + "/products/" + apple.id();

    // Sesión obligatoria; cualquier miembro puede leer; hogar ajeno y producto ajeno 404.
    mockMvc.perform(get(pricesUrl(casa.id()) + "/spending")).andExpect(status().isUnauthorized());
    mockMvc
        .perform(get(productUrl + "/history").header("Authorization", bearer(carlos.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.foodGroup").value("FRUTA"))
        .andExpect(jsonPath("$.observations").isEmpty());
    mockMvc
        .perform(
            get(productUrl + "/comparison").header("Authorization", bearer(carlos.accessToken())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.groups").isEmpty());
    mockMvc
        .perform(
            get(pricesUrl(otraCasa.id()) + "/spending")
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNotFound());
    mockMvc
        .perform(
            get(pricesUrl(casa.id()) + "/products/" + foreignProduct.id() + "/history")
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNotFound());
    mockMvc
        .perform(
            get(pricesUrl(casa.id()) + "/products/" + foreignProduct.id() + "/comparison")
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNotFound());

    // Rango inválido: formato, fecha inexistente o from > to.
    expectBadRequest(
        productUrl + "/history?from=2025-10-02&to=2025-10-01",
        ana,
        "es",
        "El rango de fechas de precios no es válido");
    expectBadRequest(
        productUrl + "/comparison?from=no-es-fecha",
        ana,
        "en",
        "The price date range is not valid");
    expectBadRequest(
        productUrl + "/history?to=2025-02-30", ana, "en", "The price date range is not valid");

    // Mes inválido y mes por defecto en la zona horaria del hogar.
    expectBadRequest(
        pricesUrl(casa.id()) + "/spending?month=2025-13",
        ana,
        "en",
        "The spending month must use YYYY-MM format");
    expectBadRequest(
        pricesUrl(casa.id()) + "/spending?month=2025-1",
        ana,
        "es",
        "El mes del gasto debe tener formato YYYY-MM");
    JsonNode current = getTree(pricesUrl(casa.id()) + "/spending", ana);
    YearMonth currentMonth = YearMonth.from(LocalDate.now(MADRID));
    assertThat(current.get("month").asText()).isEqualTo(currentMonth.toString());
    assertThat(current.get("from").asText()).isEqualTo(currentMonth.atDay(1).toString());
    assertThat(current.get("to").asText()).isEqualTo(currentMonth.atEndOfMonth().toString());
    assertThat(current.get("total").decimalValue()).isEqualByComparingTo("0.00");
    assertThat(current.get("lineCount").asInt()).isZero();
    assertThat(current.get("byStore")).isEmpty();
    assertThat(current.get("byGroup")).isEmpty();
  }

  private void expectBadRequest(String url, UserSession session, String language, String detail)
      throws Exception {
    mockMvc
        .perform(
            get(url)
                .header("Authorization", bearer(session.accessToken()))
                .header("Accept-Language", language))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.detail").value(detail));
  }

  private String pricesUrl(UUID householdId) {
    return "/api/v1/households/" + householdId + "/prices";
  }

  private String receiptsUrl(UUID householdId, UUID receiptId) {
    return "/api/v1/households/" + householdId + "/receipts/" + receiptId;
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

  private String receiptsUrl(UUID householdId) {
    return "/api/v1/households/" + householdId + "/receipts";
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
