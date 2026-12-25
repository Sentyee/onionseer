package io.github.sentyee.despensa.receipts.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import io.github.sentyee.despensa.households.api.HouseholdResponse;
import io.github.sentyee.despensa.inventory.api.ProductResponse;
import io.github.sentyee.despensa.support.InventoryTestSupport;
import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MvcResult;

class ReceiptIntegrationTest extends InventoryTestSupport {

  private static final ZoneId MADRID = ZoneId.of("Europe/Madrid");

  // ---------------------------------------------------------------------------
  // Ciclo de borrador: POST idempotente, detalle, lista, PUT, DELETE
  // ---------------------------------------------------------------------------

  @Test
  void draftLifecyclePostGetListUpdateDeleteAndIdempotence() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");
    String rawText = fixture("mercadona-2025-10-07.txt");
    UUID receiptId = UUID.randomUUID();

    JsonNode created = createReceipt(ana, casa.id(), receiptId, rawText);
    assertThat(created.get("id").asText()).isEqualTo(receiptId.toString());
    assertThat(created.get("status").asText()).isEqualTo("PENDING_REVIEW");
    assertThat(created.get("parserKey").asText()).isEqualTo("MERCADONA");
    assertThat(created.get("storeName").asText()).isEqualTo("Mercadona");
    assertThat(created.get("storeId").isNull()).isFalse();
    assertThat(created.get("purchasedAt").asText()).isEqualTo("2025-10-07");
    assertThat(created.get("total").decimalValue()).isEqualByComparingTo("19.41");
    assertThat(created.get("rawOcrText").asText()).isEqualTo(rawText);
    assertThat(created.get("uploadedBy").asText()).isEqualTo(ana.id().toString());
    assertThat(created.get("confirmedAt").isNull()).isTrue();
    assertThat(created.get("lines")).hasSize(5);
    assertThat(created.get("lines").get(0).get("lineNo").asInt()).isEqualTo(1);
    assertThat(created.get("lines").get(0).get("parsedName").asText())
        .isEqualTo("S. NEVADA GARRAFA 8L");
    assertThat(created.get("lines").get(0).get("quantity").decimalValue())
        .isEqualByComparingTo("3");
    assertThat(created.get("lines").get(0).get("unitPrice").decimalValue())
        .isEqualByComparingTo("0.92");
    assertThat(created.get("lines").get(0).get("totalPrice").decimalValue())
        .isEqualByComparingTo("2.76");
    assertThat(created.get("lines").get(1).get("unitPrice").isNull()).isTrue();
    assertThat(created.get("lines").get(4).get("lineNo").asInt()).isEqualTo(5);
    assertThat(created.get("lines").findValuesAsText("parsedName"))
        .noneMatch(name -> name.contains("PARKING"));
    UUID storeId = UUID.fromString(created.get("storeId").asText());

    JsonNode stores = getTree(storesUrl(casa.id()), ana);
    assertThat(stores).hasSize(1);
    assertThat(stores.get(0).get("id").asText()).isEqualTo(storeId.toString());
    assertThat(stores.get(0).get("name").asText()).isEqualTo("Mercadona");

    JsonNode list = getTree(receiptsUrl(casa.id()), ana);
    assertThat(list.get("totalElements").asInt()).isEqualTo(1);
    JsonNode summary = list.get("content").get(0);
    assertThat(summary.get("id").asText()).isEqualTo(receiptId.toString());
    assertThat(summary.get("status").asText()).isEqualTo("PENDING_REVIEW");
    assertThat(summary.get("storeName").asText()).isEqualTo("Mercadona");
    assertThat(summary.has("rawOcrText")).isFalse();
    assertThat(summary.has("lines")).isFalse();

    // Mismo id + mismo texto: devuelve el existente sin duplicar tienda ni líneas.
    JsonNode repeated = createReceipt(ana, casa.id(), receiptId, rawText);
    assertThat(repeated.get("lines")).hasSize(5);
    assertThat(getTree(storesUrl(casa.id()), ana)).hasSize(1);
    assertThat(countReceiptLines(receiptId)).isEqualTo(5);

    // Mismo id + texto distinto: conflicto 409.
    postJson(
            receiptsUrl(casa.id()),
            ana,
            Map.of("id", receiptId, "rawText", "MERCADONA\nTOTAL 1,00"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.detail").isNotEmpty());

    // PUT: corrige tienda reutilizando la normalizada, fecha, total y reemplaza líneas.
    ProductResponse product = createProductWithUnit(ana, casa.id(), "Leche", "L");
    UUID keptLineId = UUID.fromString(created.get("lines").get(0).get("id").asText());
    Map<String, Object> line1 = new LinkedHashMap<>();
    line1.put("id", keptLineId);
    line1.put("rawText", "1 LECHE ENTERA 2,00");
    line1.put("parsedName", "LECHE ENTERA");
    line1.put("quantity", new BigDecimal("2"));
    line1.put("unit", "L");
    line1.put("unitPrice", new BigDecimal("1.00"));
    line1.put("totalPrice", new BigDecimal("2.00"));
    line1.put("matchedProductId", product.id());
    Map<String, Object> line2 = new LinkedHashMap<>();
    line2.put("parsedName", "LINEA NUEVA");
    line2.put("quantity", new BigDecimal("2"));
    line2.put("unit", "UNIT");
    line2.put("totalPrice", new BigDecimal("3.00"));
    Map<String, Object> updateBody = new LinkedHashMap<>();
    updateBody.put("storeName", "  mercadona, s.a.u.  ");
    updateBody.put("purchasedAt", "2025-10-08");
    updateBody.put("total", new BigDecimal("20.00"));
    updateBody.put("lines", List.of(line1, line2));

    JsonNode updated =
        objectMapper.readTree(
            putJson(receiptsUrl(casa.id(), receiptId), ana, updateBody)
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString());
    assertThat(updated.get("storeId").asText()).isEqualTo(storeId.toString());
    assertThat(updated.get("storeName").asText()).isEqualTo("Mercadona");
    assertThat(updated.get("purchasedAt").asText()).isEqualTo("2025-10-08");
    assertThat(updated.get("total").decimalValue()).isEqualByComparingTo("20.00");
    assertThat(updated.get("lines")).hasSize(2);
    assertThat(updated.get("lines").get(0).get("id").asText()).isEqualTo(keptLineId.toString());
    assertThat(updated.get("lines").get(0).get("matchedProductId").asText())
        .isEqualTo(product.id().toString());
    assertThat(updated.get("lines").get(1).get("lineNo").asInt()).isEqualTo(2);
    assertThat(updated.get("lines").get(1).get("unitPrice").isNull()).isTrue();
    assertThat(getTree(storesUrl(casa.id()), ana)).hasSize(1);

    // El detalle persistido y el listado filtrado por estado ven los datos corregidos.
    JsonNode fetched = getTree(receiptsUrl(casa.id(), receiptId), ana);
    assertThat(fetched.get("lines")).hasSize(2);
    assertThat(fetched.get("purchasedAt").asText()).isEqualTo("2025-10-08");
    JsonNode pendingList = getTree(receiptsUrl(casa.id()) + "?status=PENDING_REVIEW", ana);
    assertThat(pendingList.get("totalElements").asInt()).isEqualTo(1);
    JsonNode confirmedList = getTree(receiptsUrl(casa.id()) + "?status=CONFIRMED", ana);
    assertThat(confirmedList.get("totalElements").asInt()).isZero();
    assertThat(countObservations(casa.id())).isZero();

    // DELETE lógico: deja de aparecer y no borra la tienda.
    mockMvc
        .perform(
            delete(receiptsUrl(casa.id(), receiptId))
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNoContent());
    mockMvc
        .perform(
            get(receiptsUrl(casa.id(), receiptId))
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNotFound());
    assertThat(getTree(receiptsUrl(casa.id()), ana).get("totalElements").asInt()).isZero();
    assertThat(
            jdbcTemplate.queryForObject(
                "select deleted_at is not null from receipts where id = ?",
                Boolean.class,
                receiptId))
        .isTrue();
    assertThat(getTree(storesUrl(casa.id()), ana)).hasSize(1);
  }

  // ---------------------------------------------------------------------------
  // Tiendas normalizadas únicas por hogar (no globales)
  // ---------------------------------------------------------------------------

  @Test
  void storesAreNormalizedAndUniquePerHousehold() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");
    String rawText = fixture("mercadona-2025-10-07.txt");
    JsonNode first = createReceipt(ana, casa.id(), UUID.randomUUID(), rawText);
    JsonNode second = createReceipt(ana, casa.id(), UUID.randomUUID(), rawText + "\n");

    assertThat(second.get("storeId").asText()).isEqualTo(first.get("storeId").asText());
    assertThat(getTree(storesUrl(casa.id()), ana)).hasSize(1);
    assertThat(
            jdbcTemplate.queryForObject(
                "select count(*) from stores where household_id = ?", Integer.class, casa.id()))
        .isEqualTo(1);

    UUID secondReceiptId = UUID.fromString(second.get("id").asText());
    Map<String, Object> rename = new LinkedHashMap<>();
    rename.put("storeName", "MERCADONA, S.A.U.");
    putJson(receiptsUrl(casa.id(), secondReceiptId), ana, rename).andExpect(status().isOk());
    assertThat(getTree(storesUrl(casa.id()), ana)).hasSize(1);

    // Otra tienda nueva sí se crea y el selector la devuelve ordenada.
    rename.put("storeName", "Ahorramas");
    putJson(receiptsUrl(casa.id(), secondReceiptId), ana, rename).andExpect(status().isOk());
    JsonNode stores = getTree(storesUrl(casa.id()), ana);
    assertThat(stores).hasSize(2);
    assertThat(stores.get(0).get("name").asText()).isEqualTo("Ahorramas");
    assertThat(stores.get(1).get("name").asText()).isEqualTo("Mercadona");

    // La misma cadena en otro hogar tiene su propia tienda.
    UserSession beto = registerUser();
    HouseholdResponse casaBeto = createHousehold(beto, "Casa de Beto");
    JsonNode betoReceipt = createReceipt(beto, casaBeto.id(), UUID.randomUUID(), rawText);
    assertThat(betoReceipt.get("storeId").asText()).isNotEqualTo(first.get("storeId").asText());
    assertThat(getTree(storesUrl(casaBeto.id()), beto)).hasSize(1);
  }

  // ---------------------------------------------------------------------------
  // Confirmación: productos, lotes, movimientos, observaciones e idempotencia
  // ---------------------------------------------------------------------------

  @Test
  void confirmCreatesProductLotMovementAndObservationsOnceAndDeleteRemovesObservations()
      throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");
    ProductResponse existingProduct = createProductWithUnit(ana, casa.id(), "Leche", "L");
    String rawText = fixture("mercadona-2025-10-07.txt");
    UUID receiptId = UUID.randomUUID();
    JsonNode draft = createReceipt(ana, casa.id(), receiptId, rawText);
    UUID storeId = UUID.fromString(draft.get("storeId").asText());
    UUID draftLineId = UUID.fromString(draft.get("lines").get(0).get("id").asText());

    UUID newProductId = UUID.randomUUID();
    UUID newLineId = UUID.randomUUID();
    UUID lot1Id = UUID.randomUUID();
    UUID movement1Id = UUID.randomUUID();
    UUID lot2Id = UUID.randomUUID();
    UUID movement2Id = UUID.randomUUID();

    Map<String, Object> line1 =
        confirmLine(
            draftLineId,
            "LECHE ENTERA",
            new BigDecimal("2"),
            "L",
            new BigDecimal("1.50"),
            new BigDecimal("3.00"),
            productRef(existingProduct.id(), null),
            lotBody(
                lot1Id,
                movement1Id,
                "FRIDGE",
                "2025-10-07",
                "2025-10-14",
                "RULE",
                new BigDecimal("2"),
                "L"));
    Map<String, Object> newProduct = new LinkedHashMap<>();
    newProduct.put("id", newProductId);
    newProduct.put("name", "Pan de molde");
    newProduct.put("defaultUnit", "KG");
    newProduct.put("isPriority", false);
    Map<String, Object> line2 =
        confirmLine(
            newLineId,
            "PAN DE MOLDE",
            new BigDecimal("0.5"),
            "KG",
            new BigDecimal("4.00"),
            new BigDecimal("2.00"),
            productRef(null, newProduct),
            lotBody(
                lot2Id,
                movement2Id,
                "PANTRY",
                "2025-10-07",
                "2025-10-20",
                "PRINTED",
                new BigDecimal("0.5"),
                "KG"));
    Map<String, Object> confirmBody =
        confirmBody(storeId, null, "2025-10-07", new BigDecimal("5.00"), List.of(line1, line2));

    assertThat(countObservations(casa.id())).isZero();
    assertThat(countProducts(casa.id())).isEqualTo(1);

    JsonNode confirmed = confirmReceipt(ana, casa.id(), receiptId, confirmBody);
    assertThat(confirmed.get("status").asText()).isEqualTo("CONFIRMED");
    assertThat(confirmed.get("confirmedAt").isNull()).isFalse();
    assertThat(confirmed.get("confirmedBy").asText()).isEqualTo(ana.id().toString());
    assertThat(confirmed.get("total").decimalValue()).isEqualByComparingTo("5.00");
    assertThat(confirmed.get("lines")).hasSize(2);
    assertThat(confirmed.get("lines").get(0).get("id").asText()).isEqualTo(draftLineId.toString());
    assertThat(confirmed.get("lines").get(0).get("matchedProductId").asText())
        .isEqualTo(existingProduct.id().toString());
    assertThat(confirmed.get("lines").get(1).get("id").asText()).isEqualTo(newLineId.toString());
    assertThat(confirmed.get("lines").get(1).get("matchedProductId").asText())
        .isEqualTo(newProductId.toString());

    assertThat(countProducts(casa.id())).isEqualTo(2);
    assertThat(countItems(casa.id())).isEqualTo(2);
    assertThat(countHouseholdMovements(casa.id())).isEqualTo(2);
    assertThat(countObservations(casa.id())).isEqualTo(2);
    assertThat(
            jdbcTemplate.queryForObject(
                "select name from products where id = ?", String.class, newProductId))
        .isEqualTo("Pan de molde");
    assertThat(
            jdbcTemplate.queryForObject(
                "select default_unit from products where id = ?", String.class, newProductId))
        .isEqualTo("KG");

    JsonNode items = getTree(itemsUrl(casa.id()), ana);
    assertThat(items.get("totalElements").asInt()).isEqualTo(2);
    JsonNode item1 = findById(items.get("content"), lot1Id);
    assertThat(item1.get("productId").asText()).isEqualTo(existingProduct.id().toString());
    assertThat(item1.get("kind").asText()).isEqualTo("INGREDIENT");
    assertThat(item1.get("quantity").decimalValue()).isEqualByComparingTo("2");
    assertThat(item1.get("unit").asText()).isEqualTo("L");
    assertThat(item1.get("location").asText()).isEqualTo("FRIDGE");
    assertThat(item1.get("state").asText()).isEqualTo("SEALED");
    assertThat(item1.get("expiresOn").asText()).isEqualTo("2025-10-14");
    assertThat(item1.get("expirySource").asText()).isEqualTo("RULE");

    JsonNode item2 = findById(items.get("content"), lot2Id);
    assertThat(item2.get("productId").asText()).isEqualTo(newProductId.toString());
    assertThat(item2.get("quantity").decimalValue()).isEqualByComparingTo("0.5");
    assertThat(item2.get("unit").asText()).isEqualTo("KG");
    assertThat(item2.get("printedExpiry").asText()).isEqualTo("2025-10-20");
    assertThat(item2.get("expiresOn").asText()).isEqualTo("2025-10-20");
    assertThat(item2.get("expirySource").asText()).isEqualTo("PRINTED");

    JsonNode movements = getTree(itemsUrl(casa.id(), lot1Id) + "/movements", ana);
    assertThat(movements.get("totalElements").asInt()).isEqualTo(1);
    JsonNode movement = movements.get("content").get(0);
    assertThat(movement.get("id").asText()).isEqualTo(movement1Id.toString());
    assertThat(movement.get("type").asText()).isEqualTo("ADD");
    assertThat(movement.get("quantityDelta").decimalValue()).isEqualByComparingTo("2");
    assertThat(movement.get("toLocation").asText()).isEqualTo("FRIDGE");
    assertThat(
            jdbcTemplate.queryForObject(
                "select count(*) from inventory_movements where id = ?",
                Integer.class,
                movement2Id))
        .isEqualTo(1);

    Map<String, Object> observation1 =
        jdbcTemplate.queryForMap(
            "select product_id, store_id, observed_on, unit_price, normalized_price, base_unit"
                + " from price_observations where receipt_line_id = ?",
            draftLineId);
    assertThat(observation1.get("product_id")).isEqualTo(existingProduct.id());
    assertThat(observation1.get("store_id")).isEqualTo(storeId);
    assertThat(((java.sql.Date) observation1.get("observed_on")).toLocalDate())
        .isEqualTo(LocalDate.of(2025, 10, 7));
    assertThat((BigDecimal) observation1.get("unit_price")).isEqualByComparingTo("1.50");
    assertThat((BigDecimal) observation1.get("normalized_price")).isEqualByComparingTo("1.5000");
    assertThat(observation1.get("base_unit")).isEqualTo("L");

    Map<String, Object> observation2 =
        jdbcTemplate.queryForMap(
            "select product_id, observed_on, unit_price, normalized_price, base_unit"
                + " from price_observations where receipt_line_id = ?",
            newLineId);
    assertThat(observation2.get("product_id")).isEqualTo(newProductId);
    assertThat((BigDecimal) observation2.get("unit_price")).isEqualByComparingTo("4.00");
    assertThat((BigDecimal) observation2.get("normalized_price")).isEqualByComparingTo("4.0000");
    assertThat(observation2.get("base_unit")).isEqualTo("KG");

    // Reintento de confirmación: 200 sin duplicar nada.
    JsonNode confirmedAgain = confirmReceipt(ana, casa.id(), receiptId, confirmBody);
    assertThat(confirmedAgain.get("status").asText()).isEqualTo("CONFIRMED");
    assertThat(confirmedAgain.get("confirmedAt").asText())
        .isEqualTo(confirmed.get("confirmedAt").asText());
    assertThat(countProducts(casa.id())).isEqualTo(2);
    assertThat(countItems(casa.id())).isEqualTo(2);
    assertThat(countHouseholdMovements(casa.id())).isEqualTo(2);
    assertThat(countObservations(casa.id())).isEqualTo(2);

    // Editar un ticket confirmado es 409 inmutable.
    putJson(receiptsUrl(casa.id(), receiptId), ana, Map.of("total", new BigDecimal("6.00")))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.detail").isNotEmpty());
    assertThat(getTree(receiptsUrl(casa.id(), receiptId), ana).get("total").decimalValue())
        .isEqualByComparingTo("5.00");

    // Borrado lógico de un confirmado: elimina sus observaciones; los lotes permanecen.
    mockMvc
        .perform(
            delete(receiptsUrl(casa.id(), receiptId))
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNoContent());
    assertThat(countObservations(casa.id())).isZero();
    assertThat(countItems(casa.id())).isEqualTo(2);
    mockMvc
        .perform(
            get(receiptsUrl(casa.id(), receiptId))
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNotFound());
  }

  // ---------------------------------------------------------------------------
  // Confirm y sync: ambos órdenes sin duplicar movimientos ni observaciones
  // ---------------------------------------------------------------------------

  @Test
  void syncBeforeConfirmDoesNotDuplicateProductLotMovementOrObservation() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");
    String rawText = fixture("mercadona-2025-10-07.txt");
    JsonNode draft = createReceipt(ana, casa.id(), UUID.randomUUID(), rawText);
    UUID storeId = UUID.fromString(draft.get("storeId").asText());
    UUID receiptId = UUID.fromString(draft.get("id").asText());

    UUID productId = UUID.randomUUID();
    UUID lotId = UUID.randomUUID();
    UUID movementId = UUID.randomUUID();
    JsonNode pushed =
        pushChanges(
            ana,
            casa.id(),
            List.of(
                syncChange("product", productId, "UPSERT", syncProduct("Yogur natural", "UNIT")),
                syncChange(
                    "inventory_item",
                    lotId,
                    "UPSERT",
                    syncItem(productId, "2", "UNIT", "FRIDGE", "2025-10-07", "2025-10-20", "RULE")),
                syncChange(
                    "inventory_movement",
                    movementId,
                    "UPSERT",
                    syncMovement(lotId, "ADD", "2", "FRIDGE"))));
    assertThat(statuses(pushed)).containsExactly("APPLIED", "APPLIED", "APPLIED");
    assertThat(countProducts(casa.id())).isEqualTo(1);
    assertThat(countItems(casa.id())).isEqualTo(1);
    assertThat(countHouseholdMovements(casa.id())).isEqualTo(1);

    Map<String, Object> newProduct = new LinkedHashMap<>();
    newProduct.put("id", productId);
    newProduct.put("name", "Yogur natural");
    newProduct.put("defaultUnit", "UNIT");
    newProduct.put("isPriority", false);
    Map<String, Object> line =
        confirmLine(
            UUID.randomUUID(),
            "YOGUR NATURAL",
            new BigDecimal("2"),
            "UNIT",
            new BigDecimal("1.00"),
            new BigDecimal("2.00"),
            productRef(null, newProduct),
            lotBody(
                lotId,
                movementId,
                "FRIDGE",
                "2025-10-07",
                "2025-10-20",
                "RULE",
                new BigDecimal("2"),
                "UNIT"));
    JsonNode confirmed =
        confirmReceipt(
            ana,
            casa.id(),
            receiptId,
            confirmBody(storeId, null, "2025-10-07", new BigDecimal("2.00"), List.of(line)));

    assertThat(confirmed.get("status").asText()).isEqualTo("CONFIRMED");
    assertThat(countProducts(casa.id())).isEqualTo(1);
    assertThat(countItems(casa.id())).isEqualTo(1);
    assertThat(countHouseholdMovements(casa.id())).isEqualTo(1);
    assertThat(countObservations(casa.id())).isEqualTo(1);
    assertThat(
            jdbcTemplate.queryForObject(
                "select count(*) from inventory_movements where id = ? and type = 'ADD'"
                    + " and item_id = ? and quantity_delta = 2",
                Integer.class,
                movementId,
                lotId))
        .isEqualTo(1);
  }

  @Test
  void confirmBeforeSyncDoesNotDuplicateProductLotMovementOrObservation() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");
    String rawText = fixture("mercadona-2025-10-07.txt");
    JsonNode draft = createReceipt(ana, casa.id(), UUID.randomUUID(), rawText);
    UUID storeId = UUID.fromString(draft.get("storeId").asText());
    UUID receiptId = UUID.fromString(draft.get("id").asText());

    UUID productId = UUID.randomUUID();
    UUID lotId = UUID.randomUUID();
    UUID movementId = UUID.randomUUID();
    Map<String, Object> newProduct = new LinkedHashMap<>();
    newProduct.put("id", productId);
    newProduct.put("name", "Yogur natural");
    newProduct.put("defaultUnit", "UNIT");
    newProduct.put("isPriority", false);
    Map<String, Object> line =
        confirmLine(
            UUID.randomUUID(),
            "YOGUR NATURAL",
            new BigDecimal("2"),
            "UNIT",
            new BigDecimal("1.00"),
            new BigDecimal("2.00"),
            productRef(null, newProduct),
            lotBody(
                lotId,
                movementId,
                "FRIDGE",
                "2025-10-07",
                "2025-10-20",
                "RULE",
                new BigDecimal("2"),
                "UNIT"));
    confirmReceipt(
        ana,
        casa.id(),
        receiptId,
        confirmBody(storeId, null, "2025-10-07", new BigDecimal("2.00"), List.of(line)));

    JsonNode pushed =
        pushChanges(
            ana,
            casa.id(),
            List.of(
                syncChange("product", productId, "UPSERT", syncProduct("Yogur natural", "UNIT")),
                syncChange(
                    "inventory_item",
                    lotId,
                    "UPSERT",
                    syncItem(productId, "2", "UNIT", "FRIDGE", "2025-10-07", "2025-10-20", "RULE")),
                syncChange(
                    "inventory_movement",
                    movementId,
                    "UPSERT",
                    syncMovement(lotId, "ADD", "2", "FRIDGE"))));
    assertThat(statuses(pushed)).containsExactly("APPLIED", "APPLIED", "APPLIED");
    assertThat(countProducts(casa.id())).isEqualTo(1);
    assertThat(countItems(casa.id())).isEqualTo(1);
    assertThat(countHouseholdMovements(casa.id())).isEqualTo(1);
    assertThat(countObservations(casa.id())).isEqualTo(1);
  }

  // ---------------------------------------------------------------------------
  // Validaciones, permisos, hogar ajeno 404 y rollback ante fallo
  // ---------------------------------------------------------------------------

  @Test
  void validatesInputPermissionsForeignHouseholdAndRollsBackFailedConfirm() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");
    UserSession beto = registerUser();
    HouseholdResponse casaBeto = createHousehold(beto, "Casa de Beto");
    UserSession member = registerUser();
    addMember(ana, casa.id(), member);

    // Validaciones de POST.
    postJson(receiptsUrl(casa.id()), ana, Map.of("id", UUID.randomUUID(), "rawText", "   "))
        .andExpect(status().isBadRequest());
    postJson(
            receiptsUrl(casa.id()),
            ana,
            Map.of("id", UUID.randomUUID(), "rawText", "x".repeat(20001)))
        .andExpect(status().isBadRequest());

    String rawText = fixture("mercadona-2025-10-07.txt");
    UUID receiptId = UUID.randomUUID();
    JsonNode draft = createReceipt(ana, casa.id(), receiptId, rawText);
    UUID storeId = UUID.fromString(draft.get("storeId").asText());

    Map<String, Object> validLine =
        confirmLine(
            UUID.randomUUID(),
            "LINEA",
            new BigDecimal("1"),
            "UNIT",
            null,
            new BigDecimal("1.00"),
            productRef(null, newProductMap(UUID.randomUUID(), "Producto", "UNIT")),
            lotBody(
                UUID.randomUUID(),
                UUID.randomUUID(),
                "PANTRY",
                "2025-10-07",
                "2025-10-10",
                "RULE",
                new BigDecimal("1"),
                "UNIT"));

    // Cualquier miembro puede leer/editar; un hogar ajeno recibe 404 en todo.
    mockMvc
        .perform(
            get(receiptsUrl(casa.id(), receiptId))
                .header("Authorization", bearer(member.accessToken())))
        .andExpect(status().isOk());
    mockMvc
        .perform(get(receiptsUrl(casaBeto.id())).header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNotFound());
    mockMvc
        .perform(
            get(receiptsUrl(casaBeto.id(), receiptId))
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNotFound());
    mockMvc
        .perform(get(storesUrl(casaBeto.id())).header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNotFound());
    putJson(receiptsUrl(casaBeto.id(), receiptId), ana, Map.of("total", new BigDecimal("1.00")))
        .andExpect(status().isNotFound());
    postJson(
            receiptsUrl(casaBeto.id(), receiptId) + "/confirm",
            ana,
            confirmBody(storeId, null, "2025-10-07", new BigDecimal("1.00"), List.of(validLine)))
        .andExpect(status().isNotFound());
    mockMvc
        .perform(
            delete(receiptsUrl(casaBeto.id(), receiptId))
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNotFound());

    // Confirm incompleta / fecha futura / sin tienda.
    Map<String, Object> missingDate = new LinkedHashMap<>();
    missingDate.put("storeId", storeId);
    missingDate.put("total", new BigDecimal("1.00"));
    missingDate.put("lines", List.of(validLine));
    postJson(receiptsUrl(casa.id(), receiptId) + "/confirm", ana, missingDate)
        .andExpect(status().isBadRequest());

    Map<String, Object> futureDate =
        confirmBody(
            storeId,
            null,
            LocalDate.now(MADRID).plusDays(1).toString(),
            new BigDecimal("1.00"),
            List.of(validLine));
    postJson(receiptsUrl(casa.id(), receiptId) + "/confirm", ana, futureDate)
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("purchasedAt"));

    Map<String, Object> noStore =
        confirmBody(null, null, "2025-10-07", new BigDecimal("1.00"), List.of(validLine));
    postJson(receiptsUrl(casa.id(), receiptId) + "/confirm", ana, noStore)
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("storeId"));

    // Fallo en la segunda línea: rollback total de productos/lotes/movimientos de la primera.
    UUID product1Id = UUID.randomUUID();
    Map<String, Object> goodLine =
        confirmLine(
            UUID.randomUUID(),
            "BIEN",
            new BigDecimal("1"),
            "UNIT",
            null,
            new BigDecimal("1.00"),
            productRef(null, newProductMap(product1Id, "Producto 1", "UNIT")),
            lotBody(
                UUID.randomUUID(),
                UUID.randomUUID(),
                "PANTRY",
                "2025-10-07",
                "2025-10-10",
                "RULE",
                new BigDecimal("1"),
                "UNIT"));
    UUID product2Id = UUID.randomUUID();
    Map<String, Object> badLine =
        confirmLine(
            UUID.randomUUID(),
            "MAL",
            new BigDecimal("1"),
            "KG",
            null,
            new BigDecimal("2.00"),
            productRef(null, newProductMap(product2Id, "Producto 2", "KG")),
            lotBody(
                UUID.randomUUID(),
                UUID.randomUUID(),
                "PANTRY",
                "2025-10-07",
                "2025-10-10",
                "RULE",
                new BigDecimal("1"),
                "UNIT"));
    postJson(
            receiptsUrl(casa.id(), receiptId) + "/confirm",
            ana,
            confirmBody(
                storeId, null, "2025-10-07", new BigDecimal("3.00"), List.of(goodLine, badLine)))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.errors[0].field").value("lines[1].lot.unit"));
    assertThat(countProducts(casa.id())).isZero();
    assertThat(countItems(casa.id())).isZero();
    assertThat(countHouseholdMovements(casa.id())).isZero();
    assertThat(countObservations(casa.id())).isZero();
    assertThat(getTree(receiptsUrl(casa.id(), receiptId), ana).get("status").asText())
        .isEqualTo("PENDING_REVIEW");
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private String receiptsUrl(UUID householdId) {
    return "/api/v1/households/" + householdId + "/receipts";
  }

  private String receiptsUrl(UUID householdId, UUID receiptId) {
    return receiptsUrl(householdId) + "/" + receiptId;
  }

  private String storesUrl(UUID householdId) {
    return "/api/v1/households/" + householdId + "/stores";
  }

  private JsonNode createReceipt(
      UserSession session, UUID householdId, UUID receiptId, String rawText) throws Exception {
    MvcResult result =
        postJson(receiptsUrl(householdId), session, Map.of("id", receiptId, "rawText", rawText))
            .andExpect(status().isOk())
            .andReturn();
    return objectMapper.readTree(result.getResponse().getContentAsString());
  }

  private JsonNode confirmReceipt(
      UserSession session, UUID householdId, UUID receiptId, Map<String, Object> body)
      throws Exception {
    MvcResult result =
        postJson(receiptsUrl(householdId, receiptId) + "/confirm", session, body)
            .andExpect(status().isOk())
            .andReturn();
    return objectMapper.readTree(result.getResponse().getContentAsString());
  }

  private ProductResponse createProductWithUnit(
      UserSession session, UUID householdId, String name, String unit) throws Exception {
    UUID productId = UUID.randomUUID();
    Map<String, Object> body = new HashMap<>();
    body.put("name", name);
    body.put("defaultUnit", unit);
    body.put("isPriority", false);
    MvcResult result =
        putJson(productsUrl(householdId, productId), session, body)
            .andExpect(status().isOk())
            .andReturn();
    return parse(result, ProductResponse.class);
  }

  private Map<String, Object> newProductMap(UUID id, String name, String defaultUnit) {
    Map<String, Object> map = new LinkedHashMap<>();
    map.put("id", id);
    map.put("name", name);
    map.put("defaultUnit", defaultUnit);
    map.put("isPriority", false);
    return map;
  }

  private Map<String, Object> productRef(UUID productId, Map<String, Object> newProduct) {
    Map<String, Object> map = new LinkedHashMap<>();
    if (productId != null) {
      map.put("productId", productId);
    }
    if (newProduct != null) {
      map.put("newProduct", newProduct);
    }
    return map;
  }

  private Map<String, Object> lotBody(
      UUID lotId,
      UUID movementId,
      String location,
      String purchasedOn,
      String expiresOn,
      String expirySource,
      BigDecimal quantity,
      String unit) {
    Map<String, Object> map = new LinkedHashMap<>();
    map.put("id", lotId);
    map.put("location", location);
    map.put("state", "SEALED");
    map.put("purchasedOn", purchasedOn);
    map.put("expiresOn", expiresOn);
    map.put("expirySource", expirySource);
    if ("PRINTED".equals(expirySource)) {
      map.put("printedExpiry", expiresOn);
    }
    map.put("quantity", quantity);
    map.put("unit", unit);
    map.put("movementId", movementId);
    return map;
  }

  private Map<String, Object> confirmLine(
      UUID id,
      String name,
      BigDecimal quantity,
      String unit,
      BigDecimal unitPrice,
      BigDecimal totalPrice,
      Map<String, Object> product,
      Map<String, Object> lot) {
    Map<String, Object> map = new LinkedHashMap<>();
    if (id != null) {
      map.put("id", id);
    }
    map.put("parsedName", name);
    map.put("quantity", quantity);
    map.put("unit", unit);
    if (unitPrice != null) {
      map.put("unitPrice", unitPrice);
    }
    map.put("totalPrice", totalPrice);
    map.put("product", product);
    map.put("lot", lot);
    return map;
  }

  private Map<String, Object> confirmBody(
      UUID storeId,
      String storeName,
      String purchasedAt,
      BigDecimal total,
      List<Map<String, Object>> lines) {
    Map<String, Object> map = new LinkedHashMap<>();
    if (storeId != null) {
      map.put("storeId", storeId);
    }
    if (storeName != null) {
      map.put("storeName", storeName);
    }
    map.put("purchasedAt", purchasedAt);
    map.put("total", total);
    map.put("lines", lines);
    return map;
  }

  private JsonNode findById(JsonNode array, UUID id) {
    for (JsonNode node : array) {
      if (id.toString().equals(node.get("id").asText())) {
        return node;
      }
    }
    throw new AssertionError("Missing node " + id);
  }

  private int countReceiptLines(UUID receiptId) {
    return jdbcTemplate.queryForObject(
        "select count(*) from receipt_lines where receipt_id = ?", Integer.class, receiptId);
  }

  private int countProducts(UUID householdId) {
    return jdbcTemplate.queryForObject(
        "select count(*) from products where household_id = ?", Integer.class, householdId);
  }

  private int countItems(UUID householdId) {
    return jdbcTemplate.queryForObject(
        "select count(*) from inventory_items where household_id = ?", Integer.class, householdId);
  }

  private int countHouseholdMovements(UUID householdId) {
    return jdbcTemplate.queryForObject(
        "select count(*) from inventory_movements where household_id = ?",
        Integer.class,
        householdId);
  }

  private int countObservations(UUID householdId) {
    return jdbcTemplate.queryForObject(
        "select count(*) from price_observations where household_id = ?",
        Integer.class,
        householdId);
  }

  private JsonNode pushChanges(
      UserSession session, UUID householdId, List<Map<String, Object>> changes) throws Exception {
    MvcResult result =
        postJson(
                "/api/v1/households/" + householdId + "/sync/push",
                session,
                Map.of("changes", changes))
            .andExpect(status().isOk())
            .andReturn();
    return objectMapper.readTree(result.getResponse().getContentAsString());
  }

  private Map<String, Object> syncChange(String entity, UUID id, String operation, Object payload) {
    Map<String, Object> change = new LinkedHashMap<>();
    change.put("entity", entity);
    change.put("id", id);
    change.put("operation", operation);
    change.put("payload", payload);
    return change;
  }

  private Map<String, Object> syncProduct(String name, String defaultUnit) {
    Map<String, Object> map = new LinkedHashMap<>();
    map.put("name", name);
    map.put("defaultUnit", defaultUnit);
    map.put("isPriority", false);
    return map;
  }

  private Map<String, Object> syncItem(
      UUID productId,
      String quantity,
      String unit,
      String location,
      String purchasedOn,
      String expiresOn,
      String expirySource) {
    Map<String, Object> map = new LinkedHashMap<>();
    map.put("productId", productId);
    map.put("kind", "INGREDIENT");
    map.put("quantity", new BigDecimal(quantity));
    map.put("unit", unit);
    map.put("location", location);
    map.put("state", "SEALED");
    map.put("purchasedOn", purchasedOn);
    map.put("expiresOn", expiresOn);
    map.put("expirySource", expirySource);
    return map;
  }

  private Map<String, Object> syncMovement(
      UUID itemId, String type, String quantityDelta, String toLocation) {
    Map<String, Object> map = new LinkedHashMap<>();
    map.put("itemId", itemId);
    map.put("type", type);
    map.put("quantityDelta", new BigDecimal(quantityDelta));
    map.put("toLocation", toLocation);
    return map;
  }

  private List<String> statuses(JsonNode response) {
    List<String> list = new ArrayList<>();
    for (JsonNode result : response.get("results")) {
      list.add(result.get("status").asText());
    }
    return list;
  }

  private String fixture(String name) throws IOException {
    try (InputStream in = getClass().getResourceAsStream("/receipts/" + name)) {
      if (in == null) {
        throw new IOException("Missing fixture: " + name);
      }
      return new String(in.readAllBytes(), StandardCharsets.UTF_8);
    }
  }
}
