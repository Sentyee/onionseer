package io.github.sentyee.despensa.sync.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import io.github.sentyee.despensa.households.api.HouseholdResponse;
import io.github.sentyee.despensa.inventory.api.InventoryItemResponse;
import io.github.sentyee.despensa.inventory.api.ProductResponse;
import io.github.sentyee.despensa.support.InventoryTestSupport;
import io.github.sentyee.despensa.sync.domain.SyncEntity;
import io.github.sentyee.despensa.sync.service.SyncCursor;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;

class SyncIntegrationTest extends InventoryTestSupport {

  private static final UUID FIXED_1 = UUID.fromString("00000000-0000-0000-0000-000000000001");
  private static final UUID FIXED_2 = UUID.fromString("00000000-0000-0000-0000-000000000002");
  private static final UUID FIXED_3 = UUID.fromString("00000000-0000-0000-0000-000000000003");

  @Test
  void pullInitialAndIncrementalIncludesLogicalDeletes() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");
    UserSession beto = registerUser();
    HouseholdResponse casaBeto = createHousehold(beto, "Casa de Beto");
    createProduct(beto, casaBeto.id(), "Pan ajeno");

    ProductResponse product = createProduct(ana, casa.id(), "Leche");
    Map<String, Object> body = ingredientBody(product.id(), "2", "FRIDGE");
    InventoryItemResponse item = createIngredientItem(ana, casa.id(), product.id(), "2", "FRIDGE");

    // Pull inicial: producto, lote y el movimiento ADD que generó el alta por REST.
    JsonNode initial = pull(ana, casa.id(), null);
    JsonNode initialChanges = initial.get("changes");
    assertThat(initialChanges.size()).isEqualTo(3);
    assertThat(initial.get("nextCursor").asText()).isNotBlank();
    // Orden por (timestamp, entidad, id): el alta del producto fue antes que el lote y su
    // movimiento.
    assertThat(entityNames(initialChanges))
        .containsExactly("product", "inventory_item", "inventory_movement");

    JsonNode productChange = changeOf(initial, "product", product.id());
    assertThat(productChange.get("operation").asText()).isEqualTo("UPSERT");
    assertThat(productChange.get("payload").get("name").asText()).isEqualTo("Leche");
    assertThat(productChange.get("payload").get("deletedAt").isNull()).isTrue();
    assertThat(productChange.get("updatedAt").asText()).isNotBlank();

    JsonNode itemChange = changeOf(initial, "inventory_item", item.id());
    assertThat(itemChange.get("operation").asText()).isEqualTo("UPSERT");
    assertThat(itemChange.get("payload").get("location").asText()).isEqualTo("FRIDGE");
    assertThat(itemChange.get("payload").get("quantity").decimalValue()).isEqualByComparingTo("2");

    JsonNode movement = findMovementChange(initial, "ADD", "FRIDGE");
    assertThat(movement).isNotNull();
    assertThat(movement.get("payload").get("itemId").asText()).isEqualTo(item.id().toString());

    // Pull sin cambios: devuelve la lista vacía y conserva exactamente el cursor recibido.
    String cursor = initial.get("nextCursor").asText();
    JsonNode empty = pull(ana, casa.id(), cursor);
    assertThat(empty.get("changes").size()).isZero();
    assertThat(empty.get("nextCursor").asText()).isEqualTo(cursor);

    // Edición por REST: aparecen el lote y su movimiento ADJUST, no el producto ni el ADD antiguo.
    body.put("quantity", new BigDecimal("3"));
    putJson(itemsUrl(casa.id(), item.id()), ana, body).andExpect(status().isOk());
    JsonNode afterEdit = pull(ana, casa.id(), cursor);
    assertThat(afterEdit.get("changes").size()).isEqualTo(2);
    JsonNode editedItem = changeOf(afterEdit, "inventory_item", item.id());
    assertThat(editedItem.get("payload").get("quantity").decimalValue()).isEqualByComparingTo("3");
    JsonNode adjust =
        findChangeByPayload(
            afterEdit, "inventory_movement", "type", "ADJUST", "itemId", item.id().toString());
    assertThat(adjust).isNotNull();
    assertThat(adjust.get("payload").get("quantityDelta").decimalValue()).isEqualByComparingTo("1");
    cursor = afterEdit.get("nextCursor").asText();

    // Borrado lógico del lote: aparece como DELETE con deletedAt en el payload.
    mockMvc
        .perform(
            delete(itemsUrl(casa.id(), item.id()))
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNoContent());
    JsonNode afterItemDelete = pull(ana, casa.id(), cursor);
    assertThat(afterItemDelete.get("changes").size()).isEqualTo(1);
    JsonNode deletedItem = changeOf(afterItemDelete, "inventory_item", item.id());
    assertThat(deletedItem.get("operation").asText()).isEqualTo("DELETE");
    assertThat(deletedItem.get("payload").get("deletedAt").isNull()).isFalse();
    cursor = afterItemDelete.get("nextCursor").asText();

    // Borrado lógico del producto, ya sin lotes activos.
    mockMvc
        .perform(
            delete(productsUrl(casa.id(), product.id()))
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNoContent());
    JsonNode afterProductDelete = pull(ana, casa.id(), cursor);
    assertThat(afterProductDelete.get("changes").size()).isEqualTo(1);
    JsonNode deletedProduct = changeOf(afterProductDelete, "product", product.id());
    assertThat(deletedProduct.get("operation").asText()).isEqualTo("DELETE");
    assertThat(deletedProduct.get("payload").get("deletedAt").isNull()).isFalse();

    // Nada del otro hogar se ha colado en ningún pull.
    assertThat(pull(ana, casa.id(), null).toString()).doesNotContain(casaBeto.id().toString());
  }

  @Test
  void pullCursorTieBreaksSameTimestampByEntityAndId() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");

    putJson(productsUrl(casa.id(), FIXED_1), ana, productBody("Producto 1"))
        .andExpect(status().isOk());
    putJson(productsUrl(casa.id(), FIXED_3), ana, productBody("Producto 3"))
        .andExpect(status().isOk());
    putJson(itemsUrl(casa.id(), FIXED_2), ana, ingredientBody(FIXED_1, "1", "PANTRY"))
        .andExpect(status().isOk());

    // Forzamos las cuatro filas (2 productos, 1 lote y su movimiento ADD) al mismo timestamp.
    Instant t = Instant.parse("2026-01-15T10:00:00Z");
    OffsetDateTime dbTimestamp = OffsetDateTime.ofInstant(t, ZoneOffset.UTC);
    jdbcTemplate.update(
        "update products set updated_at = ? where household_id = ?", dbTimestamp, casa.id());
    jdbcTemplate.update(
        "update inventory_items set updated_at = ? where household_id = ?", dbTimestamp, casa.id());
    jdbcTemplate.update(
        "update inventory_movements set created_at = ? where household_id = ?",
        dbTimestamp,
        casa.id());

    JsonNode initial = pull(ana, casa.id(), null);
    JsonNode changes = initial.get("changes");
    assertThat(changes.size()).isEqualTo(4);
    assertThat(entityNames(changes))
        .containsExactly("inventory_item", "inventory_movement", "product", "product");
    assertThat(changes.get(0).get("id").asText()).isEqualTo(FIXED_2.toString());
    assertThat(changes.get(1).get("entity").asText()).isEqualTo("inventory_movement");
    assertThat(changes.get(2).get("id").asText()).isEqualTo(FIXED_1.toString());
    assertThat(changes.get(3).get("id").asText()).isEqualTo(FIXED_3.toString());
    for (JsonNode change : changes) {
      assertThat(Instant.parse(change.get("updatedAt").asText())).isEqualTo(t);
    }

    // Cursor justo en el primer lote: el siguiente pull no lo repite y trae el resto en orden.
    String afterItem = new SyncCursor(t, SyncEntity.INVENTORY_ITEM, FIXED_2).encode();
    JsonNode fromItem = pull(ana, casa.id(), afterItem);
    assertThat(fromItem.get("changes").size()).isEqualTo(3);
    assertThat(entityNames(fromItem.get("changes")))
        .containsExactly("inventory_movement", "product", "product");

    // Cursor en el primer producto: solo queda el segundo producto (mismo timestamp, id mayor).
    String afterProduct = new SyncCursor(t, SyncEntity.PRODUCT, FIXED_1).encode();
    JsonNode fromProduct = pull(ana, casa.id(), afterProduct);
    assertThat(fromProduct.get("changes").size()).isEqualTo(1);
    assertThat(fromProduct.get("changes").get(0).get("id").asText()).isEqualTo(FIXED_3.toString());

    // Cursor con UUID menor que el del lote: incluye las cuatro filas sin duplicados.
    String beforeItem = new SyncCursor(t, SyncEntity.INVENTORY_ITEM, new UUID(0, 0)).encode();
    JsonNode fromBefore = pull(ana, casa.id(), beforeItem);
    assertThat(fromBefore.get("changes").size()).isEqualTo(4);
    assertThat(distinctIds(fromBefore.get("changes"))).isEqualTo(4);
  }

  @Test
  void pushAppliesBatchWithoutAutomaticMovementsAndRetryIsIdempotent() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");

    UUID productId = UUID.randomUUID();
    UUID itemId = UUID.randomUUID();
    UUID movementId = UUID.randomUUID();

    Map<String, Object> productPayload = productBody("Leche");
    productPayload.put("createdAt", "2000-01-01T00:00:00Z");
    productPayload.put("updatedAt", "2000-01-01T00:00:00Z");
    Map<String, Object> itemPayload = ingredientBody(productId, "1.5", "FRIDGE");
    itemPayload.put("createdAt", "2000-01-01T00:00:00Z");
    itemPayload.put("updatedAt", "2000-01-01T00:00:00Z");
    itemPayload.put("openedAt", "2026-05-01T08:00:00Z");
    itemPayload.put("thawedAt", "2026-05-02T09:30:00Z");
    Map<String, Object> movementPayload =
        movementPayload(itemId, "ADD", "1.5", null, "FRIDGE", null);
    movementPayload.put("createdAt", "2000-01-01T00:00:00Z");
    movementPayload.put("userId", UUID.randomUUID().toString());

    List<Map<String, Object>> changes =
        List.of(
            change("product", productId, "UPSERT", productPayload),
            change("inventory_item", itemId, "UPSERT", itemPayload),
            change("inventory_movement", movementId, "UPSERT", movementPayload));

    JsonNode results = pushChanges(ana, casa.id(), changes);
    assertThat(statuses(results)).containsExactly("APPLIED", "APPLIED", "APPLIED");
    assertThat(results.get("results").get(0).has("reason")).isFalse();

    // El lote se aplicó SIN movimiento automático: solo existe el que envió el cliente.
    assertThat(countMovements(itemId)).isEqualTo(1);
    assertThat(
            jdbcTemplate.queryForObject(
                "select type from inventory_movements where id = ?", String.class, movementId))
        .isEqualTo("ADD");
    assertThat(
            jdbcTemplate.queryForObject(
                "select user_id from inventory_movements where id = ?", UUID.class, movementId))
        .isEqualTo(ana.id());
    assertThat(
            jdbcTemplate.queryForObject(
                "select updated_by from inventory_items where id = ?", UUID.class, itemId))
        .isEqualTo(ana.id());
    assertThat(
            jdbcTemplate.queryForObject(
                "select updated_by from products where id = ?", UUID.class, productId))
        .isEqualTo(ana.id());

    // Las fechas del payload se ignoran: mandan las del servidor.
    JsonNode pulled = pull(ana, casa.id(), null);
    assertThat(pulled.get("changes").size()).isEqualTo(3);
    JsonNode pulledProduct = changeOf(pulled, "product", productId);
    JsonNode pulledItem = changeOf(pulled, "inventory_item", itemId);
    JsonNode pulledMovement = changeOf(pulled, "inventory_movement", movementId);
    assertThat(pulledProduct.get("payload").get("createdAt").asText()).doesNotStartWith("2000");
    assertThat(pulledProduct.get("payload").get("updatedAt").asText()).doesNotStartWith("2000");
    assertThat(pulledItem.get("payload").get("createdAt").asText()).doesNotStartWith("2000");
    assertThat(pulledItem.get("payload").get("openedAt").asText())
        .isEqualTo("2026-05-01T08:00:00Z");
    assertThat(pulledItem.get("payload").get("thawedAt").asText())
        .isEqualTo("2026-05-02T09:30:00Z");
    assertThat(pulledMovement.get("payload").get("createdAt").asText()).doesNotStartWith("2000");
    assertThat(pulledMovement.get("payload").get("userId").asText()).isEqualTo(ana.id().toString());

    // Reintento idéntico tras perder la respuesta: APPLIED y sin cambios nuevos en el pull.
    String cursor = pulled.get("nextCursor").asText();
    JsonNode retry = pushChanges(ana, casa.id(), changes);
    assertThat(statuses(retry)).containsExactly("APPLIED", "APPLIED", "APPLIED");
    JsonNode afterRetry = pull(ana, casa.id(), cursor);
    assertThat(afterRetry.get("changes").size()).isZero();
    assertThat(countMovements(itemId)).isEqualTo(1);
  }

  @Test
  void pushAcceptsOptionalFoodGroupAndRejectsInvalidOne() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");
    UUID productId = UUID.randomUUID();
    Map<String, Object> payload = productBody("Yogur natural");
    payload.put("foodGroup", "LACTEO");

    JsonNode result =
        pushChanges(ana, casa.id(), List.of(change("product", productId, "UPSERT", payload)));
    assertThat(statuses(result)).containsExactly("APPLIED");

    JsonNode pulled = pull(ana, casa.id(), null);
    JsonNode product = changeOf(pulled, "product", productId);
    assertThat(product.get("payload").get("foodGroup").asText()).isEqualTo("LACTEO");

    UUID invalidId = UUID.randomUUID();
    Map<String, Object> invalid = productBody("Inventado");
    invalid.put("foodGroup", "INVENTADO");
    JsonNode rejected =
        pushChanges(ana, casa.id(), List.of(change("product", invalidId, "UPSERT", invalid)));
    assertThat(statuses(rejected)).containsExactly("REJECTED");
    assertThat(rejected.get("results").get(0).get("reason").asText()).isEqualTo("INVALID_PAYLOAD");
    assertThat(countProduct(invalidId)).isZero();

    UUID lecheId = UUID.fromString("00000000-0000-4000-8000-000000000133");
    UUID mismatchId = UUID.randomUUID();
    Map<String, Object> mismatch = productBody("Leche");
    mismatch.put("catalogFoodId", lecheId);
    mismatch.put("foodGroup", "FRUTA");
    mismatch.put("defaultUnit", "L");
    JsonNode mismatchResult =
        pushChanges(ana, casa.id(), List.of(change("product", mismatchId, "UPSERT", mismatch)));
    assertThat(statuses(mismatchResult)).containsExactly("REJECTED");
    assertThat(mismatchResult.get("results").get(0).get("reason").asText())
        .isEqualTo("INVALID_PAYLOAD");
    assertThat(countProduct(mismatchId)).isZero();
  }

  @Test
  void movementDuplicatesRejectsDeletesAndForeignItems() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");
    ProductResponse product = createProduct(ana, casa.id(), "Leche");
    InventoryItemResponse item = createIngredientItem(ana, casa.id(), product.id(), "2", "FRIDGE");
    UUID originalMovementId =
        jdbcTemplate.queryForObject(
            "select id from inventory_movements where item_id = ?", UUID.class, item.id());

    UserSession beto = registerUser();
    HouseholdResponse casaBeto = createHousehold(beto, "Casa de Beto");
    ProductResponse betoProduct = createProduct(beto, casaBeto.id(), "Pan");
    InventoryItemResponse betoItem =
        createIngredientItem(beto, casaBeto.id(), betoProduct.id(), "1", "PANTRY");
    UUID betoMovementId =
        jdbcTemplate.queryForObject(
            "select id from inventory_movements where item_id = ?", UUID.class, betoItem.id());

    // Mismo UUID en el mismo hogar: APPLIED sin tocar nada, aunque el payload sea distinto.
    JsonNode duplicate =
        pushChanges(
            ana,
            casa.id(),
            List.of(
                change(
                    "inventory_movement",
                    originalMovementId,
                    "UPSERT",
                    movementPayload(item.id(), "CONSUME", "-1", null, null, null))));
    assertThat(statuses(duplicate)).containsExactly("APPLIED");
    assertThat(countMovements(item.id())).isEqualTo(1);
    assertThat(
            jdbcTemplate.queryForObject(
                "select type from inventory_movements where id = ?",
                String.class,
                originalMovementId))
        .isEqualTo("ADD");

    // Movimiento cuyo lote es de otro hogar: rechazado y no se inserta.
    UUID foreignItemMovementId = UUID.randomUUID();
    JsonNode foreignItem =
        pushChanges(
            ana,
            casa.id(),
            List.of(
                change(
                    "inventory_movement",
                    foreignItemMovementId,
                    "UPSERT",
                    movementPayload(betoItem.id(), "ADD", "1", null, "FRIDGE", null))));
    assertThat(statuses(foreignItem)).containsExactly("REJECTED");
    assertThat(foreignItem.get("results").get(0).get("reason").asText()).isEqualTo("NOT_FOUND");
    assertThat(countMovementById(foreignItemMovementId)).isZero();

    // UUID de movimiento que ya existe en otro hogar: rechazado, no se reclama ni se modifica.
    JsonNode foreignMovement =
        pushChanges(
            ana,
            casa.id(),
            List.of(
                change(
                    "inventory_movement",
                    betoMovementId,
                    "UPSERT",
                    movementPayload(item.id(), "ADD", "1", null, "FRIDGE", null))));
    assertThat(statuses(foreignMovement)).containsExactly("REJECTED");
    assertThat(foreignMovement.get("results").get(0).get("reason").asText()).isEqualTo("NOT_FOUND");
    assertThat(
            jdbcTemplate.queryForObject(
                "select household_id from inventory_movements where id = ?",
                UUID.class,
                betoMovementId))
        .isEqualTo(casaBeto.id());

    // Movimiento válido nuevo: APPLIED.
    UUID movementId = UUID.randomUUID();
    JsonNode valid =
        pushChanges(
            ana,
            casa.id(),
            List.of(
                change(
                    "inventory_movement",
                    movementId,
                    "UPSERT",
                    movementPayload(item.id(), "ADD", "1.5", null, "FRIDGE", null))));
    assertThat(statuses(valid)).containsExactly("APPLIED");
    assertThat(countMovements(item.id())).isEqualTo(2);

    // Borrar un movimiento: rechazado, los movimientos son append-only.
    JsonNode deleteMovement =
        pushChanges(
            ana, casa.id(), List.of(change("inventory_movement", movementId, "DELETE", null)));
    assertThat(statuses(deleteMovement)).containsExactly("REJECTED");
    assertThat(deleteMovement.get("results").get(0).get("reason").asText())
        .isEqualTo("MOVEMENT_IMMUTABLE");
    assertThat(countMovementById(movementId)).isEqualTo(1);

    // Payloads inválidos de movimiento: rechazados con INVALID_PAYLOAD y sin insertar filas.
    List<Map<String, Object>> invalidChanges = new ArrayList<>();
    Map<String, Object> moveWithoutTo =
        movementPayload(item.id(), "MOVE", null, "FRIDGE", null, null);
    invalidChanges.add(change("inventory_movement", UUID.randomUUID(), "UPSERT", moveWithoutTo));
    invalidChanges.add(
        change(
            "inventory_movement",
            UUID.randomUUID(),
            "UPSERT",
            movementPayload(item.id(), "ADD", "0", null, "FRIDGE", null)));
    invalidChanges.add(
        change(
            "inventory_movement",
            UUID.randomUUID(),
            "UPSERT",
            movementPayload(item.id(), "CONSUME", "1", null, null, null)));
    invalidChanges.add(
        change(
            "inventory_movement",
            UUID.randomUUID(),
            "UPSERT",
            movementPayload(item.id(), "DISCARD", "-1", null, null, null)));
    invalidChanges.add(change("inventory_movement", UUID.randomUUID(), "UPSERT", "no-es-objeto"));
    Map<String, Object> unknownType = new HashMap<>();
    unknownType.put("itemId", item.id());
    unknownType.put("type", "EAT");
    unknownType.put("quantityDelta", 1);
    invalidChanges.add(change("inventory_movement", UUID.randomUUID(), "UPSERT", unknownType));

    JsonNode invalidResults = pushChanges(ana, casa.id(), invalidChanges);
    assertThat(statuses(invalidResults)).containsOnly("REJECTED");
    for (JsonNode result : invalidResults.get("results")) {
      assertThat(result.get("reason").asText()).isEqualTo("INVALID_PAYLOAD");
    }
    assertThat(countMovements(item.id())).isEqualTo(2);
  }

  @Test
  void pushRejectionsAreIndependentAndProductDeleteChecksActiveItems() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");
    UserSession beto = registerUser();
    HouseholdResponse casaBeto = createHousehold(beto, "Casa de Beto");
    ProductResponse betoProduct = createProduct(beto, casaBeto.id(), "Pan");

    UUID product1 = UUID.randomUUID();
    UUID missingProduct = UUID.randomUUID();
    UUID rejectedItem = UUID.randomUUID();
    UUID invalidProduct = UUID.randomUUID();
    UUID rejectedMovement = UUID.randomUUID();
    UUID item2 = UUID.randomUUID();
    UUID movement2 = UUID.randomUUID();

    Map<String, Object> priorityWithoutMin = productBody("Producto inválido");
    priorityWithoutMin.put("isPriority", true);

    List<Map<String, Object>> changes =
        List.of(
            // Producto ajeno con el mismo UUID: rechazado sin revelar que existe en otro hogar.
            change("product", betoProduct.id(), "UPSERT", productBody("Hackeado")),
            // Producto válido: debe aplicarse aunque el resto del lote falle.
            change("product", product1, "UPSERT", productBody("Leche")),
            // Lote que referencia un producto inexistente.
            change(
                "inventory_item",
                rejectedItem,
                "UPSERT",
                ingredientBody(missingProduct, "1", "PANTRY")),
            // Producto inválido (prioritario sin cantidad mínima).
            change("product", invalidProduct, "UPSERT", priorityWithoutMin),
            // Movimiento de un lote que fue rechazado en este mismo push.
            change(
                "inventory_movement",
                rejectedMovement,
                "UPSERT",
                movementPayload(rejectedItem, "ADD", "1", null, "PANTRY", null)),
            // Lote y movimiento válidos: deben aplicarse de forma independiente.
            change("inventory_item", item2, "UPSERT", ingredientBody(product1, "2", "PANTRY")),
            change(
                "inventory_movement",
                movement2,
                "UPSERT",
                movementPayload(item2, "ADD", "2", null, "PANTRY", null)));

    JsonNode results = pushChanges(ana, casa.id(), changes);
    JsonNode rows = results.get("results");
    assertThat(rows.size()).isEqualTo(7);
    assertThat(rows.get(0).get("status").asText()).isEqualTo("REJECTED");
    assertThat(rows.get(0).get("reason").asText()).isEqualTo("NOT_FOUND");
    assertThat(rows.get(1).get("status").asText()).isEqualTo("APPLIED");
    assertThat(rows.get(2).get("status").asText()).isEqualTo("REJECTED");
    assertThat(rows.get(2).get("reason").asText()).isEqualTo("NOT_FOUND");
    assertThat(rows.get(3).get("status").asText()).isEqualTo("REJECTED");
    assertThat(rows.get(3).get("reason").asText()).isEqualTo("INVALID_PAYLOAD");
    assertThat(rows.get(4).get("status").asText()).isEqualTo("REJECTED");
    assertThat(rows.get(4).get("reason").asText()).isEqualTo("NOT_FOUND");
    assertThat(rows.get(5).get("status").asText()).isEqualTo("APPLIED");
    assertThat(rows.get(6).get("status").asText()).isEqualTo("APPLIED");

    // Cada resultado conserva entidad e id del cambio original.
    assertThat(rows.get(0).get("entity").asText()).isEqualTo("product");
    assertThat(rows.get(0).get("id").asText()).isEqualTo(betoProduct.id().toString());
    assertThat(rows.get(5).get("id").asText()).isEqualTo(item2.toString());
    assertThat(rows.get(6).get("id").asText()).isEqualTo(movement2.toString());

    // Solo se persistió lo aplicado; lo rechazado no dejó rastro y el producto ajeno sigue intacto.
    assertThat(countProduct(product1)).isEqualTo(1);
    assertThat(countProduct(invalidProduct)).isZero();
    assertThat(countItem(rejectedItem)).isZero();
    assertThat(countItem(item2)).isEqualTo(1);
    assertThat(countMovements(item2)).isEqualTo(1);
    assertThat(countMovementById(rejectedMovement)).isZero();
    assertThat(
            jdbcTemplate.queryForObject(
                "select name from products where id = ?", String.class, betoProduct.id()))
        .isEqualTo("Pan");

    // Borrar el producto con un lote activo: rechazado con motivo y sin tocarlo.
    JsonNode deleteWithItems =
        pushChanges(ana, casa.id(), List.of(change("product", product1, "DELETE", null)));
    assertThat(statuses(deleteWithItems)).containsExactly("REJECTED");
    assertThat(deleteWithItems.get("results").get(0).get("reason").asText())
        .isEqualTo("PRODUCT_HAS_ACTIVE_ITEMS");
    assertThat(
            jdbcTemplate.queryForObject(
                "select deleted_at from products where id = ?", Object.class, product1))
        .isNull();

    // Borrados idempotentes: lote (dos veces) y después producto (dos veces).
    JsonNode deletes =
        pushChanges(
            ana,
            casa.id(),
            List.of(
                change("inventory_item", item2, "DELETE", null),
                change("inventory_item", item2, "DELETE", null),
                change("product", product1, "DELETE", null),
                change("product", product1, "DELETE", null),
                change("product", UUID.randomUUID(), "DELETE", null),
                change("inventory_item", UUID.randomUUID(), "DELETE", null)));
    assertThat(rowsOf(deletes, 0, 4)).containsOnly("APPLIED");
    assertThat(deletes.get("results").get(4).get("status").asText()).isEqualTo("REJECTED");
    assertThat(deletes.get("results").get(4).get("reason").asText()).isEqualTo("NOT_FOUND");
    assertThat(deletes.get("results").get(5).get("status").asText()).isEqualTo("REJECTED");
    assertThat(deletes.get("results").get(5).get("reason").asText()).isEqualTo("NOT_FOUND");

    JsonNode afterDeletes = pull(ana, casa.id(), null);
    assertThat(changeOf(afterDeletes, "inventory_item", item2).get("operation").asText())
        .isEqualTo("DELETE");
    assertThat(changeOf(afterDeletes, "product", product1).get("operation").asText())
        .isEqualTo("DELETE");
  }

  @Test
  void pushUpsertRevivesSoftDeletedRowsAndItemRequiresActiveProduct() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");
    UUID productId = UUID.randomUUID();
    UUID itemId = UUID.randomUUID();

    JsonNode created =
        pushChanges(
            ana,
            casa.id(),
            List.of(
                change("product", productId, "UPSERT", productBody("Yogur")),
                change(
                    "inventory_item", itemId, "UPSERT", ingredientBody(productId, "2", "FRIDGE"))));
    assertThat(statuses(created)).containsExactly("APPLIED", "APPLIED");
    assertThat(countMovements(itemId)).isZero();

    JsonNode deleted =
        pushChanges(
            ana,
            casa.id(),
            List.of(
                change("inventory_item", itemId, "DELETE", null),
                change("product", productId, "DELETE", null)));
    assertThat(statuses(deleted)).containsExactly("APPLIED", "APPLIED");
    JsonNode afterDeletes = pull(ana, casa.id(), null);
    assertThat(changeOf(afterDeletes, "inventory_item", itemId).get("operation").asText())
        .isEqualTo("DELETE");
    assertThat(changeOf(afterDeletes, "product", productId).get("operation").asText())
        .isEqualTo("DELETE");
    String cursor = afterDeletes.get("nextCursor").asText();

    // Revivir un lote cuyo producto sigue borrado no se permite: el producto debe estar activo.
    JsonNode reviveItemFirst =
        pushChanges(
            ana,
            casa.id(),
            List.of(
                change(
                    "inventory_item", itemId, "UPSERT", ingredientBody(productId, "2", "FRIDGE"))));
    assertThat(statuses(reviveItemFirst)).containsExactly("REJECTED");
    assertThat(reviveItemFirst.get("results").get(0).get("reason").asText()).isEqualTo("NOT_FOUND");

    // Revivir el producto: UPSERT posterior, deletedAt vuelve a null y updatedAt avanza.
    JsonNode reviveProduct =
        pushChanges(
            ana, casa.id(), List.of(change("product", productId, "UPSERT", productBody("Yogur"))));
    assertThat(statuses(reviveProduct)).containsExactly("APPLIED");
    JsonNode afterProductRevive = pull(ana, casa.id(), cursor);
    assertThat(afterProductRevive.get("changes").size()).isEqualTo(1);
    JsonNode revivedProduct = changeOf(afterProductRevive, "product", productId);
    assertThat(revivedProduct.get("operation").asText()).isEqualTo("UPSERT");
    assertThat(revivedProduct.get("payload").get("deletedAt").isNull()).isTrue();
    cursor = afterProductRevive.get("nextCursor").asText();

    // Ahora el lote sí puede revivir, y sin generar movimientos automáticos.
    JsonNode reviveItem =
        pushChanges(
            ana,
            casa.id(),
            List.of(
                change(
                    "inventory_item", itemId, "UPSERT", ingredientBody(productId, "2", "FRIDGE"))));
    assertThat(statuses(reviveItem)).containsExactly("APPLIED");
    JsonNode afterItemRevive = pull(ana, casa.id(), cursor);
    assertThat(afterItemRevive.get("changes").size()).isEqualTo(1);
    JsonNode revivedItem = changeOf(afterItemRevive, "inventory_item", itemId);
    assertThat(revivedItem.get("operation").asText()).isEqualTo("UPSERT");
    assertThat(revivedItem.get("payload").get("deletedAt").isNull()).isTrue();
    assertThat(countMovements(itemId)).isZero();
  }

  @Test
  void foreignHouseholdGetsNotFoundAndMemberCanPullAndPush() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");
    ProductResponse product = createProduct(ana, casa.id(), "Leche");

    UserSession beto = registerUser();
    createHousehold(beto, "Casa de Beto");

    pullRequest(beto, casa.id(), null).andExpect(status().isNotFound());
    postJson(pushUrl(casa.id()), beto, Map.of("changes", List.of()))
        .andExpect(status().isNotFound());
    postJson(
            pushUrl(casa.id()),
            beto,
            Map.of(
                "changes",
                List.of(change("product", UUID.randomUUID(), "UPSERT", productBody("Intruso")))))
        .andExpect(status().isNotFound());
    assertThat(
            jdbcTemplate.queryForObject(
                "select count(*) from products where household_id = ?", Integer.class, casa.id()))
        .isEqualTo(1);
    assertThat(
            jdbcTemplate.queryForObject(
                "select count(*) from products where name = ?", Integer.class, "Intruso"))
        .isZero();

    // Tras unirse como MEMBER, Beto puede hacer pull y push en el hogar.
    addMember(ana, casa.id(), beto);
    JsonNode memberPull = pull(beto, casa.id(), null);
    assertThat(changeOf(memberPull, "product", product.id())).isNotNull();

    UUID memberProduct = UUID.randomUUID();
    JsonNode memberPush =
        pushChanges(
            beto,
            casa.id(),
            List.of(change("product", memberProduct, "UPSERT", productBody("Huevos"))));
    assertThat(statuses(memberPush)).containsExactly("APPLIED");
    assertThat(changeOf(pull(ana, casa.id(), null), "product", memberProduct)).isNotNull();

    JsonNode emptyPush = pushChanges(beto, casa.id(), List.of());
    assertThat(emptyPush.get("results").size()).isZero();
  }

  @Test
  void invalidCursorReturnsBadRequest() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");

    pullRequest(ana, casa.id(), "esto-no-es-un-cursor")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.status").value(400));
    String tampered =
        Base64.getUrlEncoder()
            .withoutPadding()
            .encodeToString("v1|no-es-fecha|product|x".getBytes(StandardCharsets.UTF_8));
    pullRequest(ana, casa.id(), tampered).andExpect(status().isBadRequest());

    // El lote de push vacío es válido y devuelve una lista de resultados vacía.
    JsonNode empty = pushChanges(ana, casa.id(), List.of());
    assertThat(empty.get("results").size()).isZero();

    // Un cambio sin entidad o sin operación es una petición mal formada (400).
    Map<String, Object> broken = new LinkedHashMap<>();
    broken.put("id", UUID.randomUUID());
    broken.put("operation", "UPSERT");
    broken.put("payload", productBody("Leche"));
    postJson(pushUrl(casa.id()), ana, Map.of("changes", List.of(broken)))
        .andExpect(status().isBadRequest());
  }

  private String pullUrl(UUID householdId) {
    return "/api/v1/households/" + householdId + "/sync/pull";
  }

  private String pushUrl(UUID householdId) {
    return "/api/v1/households/" + householdId + "/sync/push";
  }

  private ResultActions pullRequest(UserSession session, UUID householdId, String since)
      throws Exception {
    var request = get(pullUrl(householdId)).header("Authorization", bearer(session.accessToken()));
    if (since != null) {
      request.param("since", since);
    }
    return mockMvc.perform(request);
  }

  private JsonNode pull(UserSession session, UUID householdId, String since) throws Exception {
    MvcResult result =
        pullRequest(session, householdId, since).andExpect(status().isOk()).andReturn();
    return objectMapper.readTree(result.getResponse().getContentAsString());
  }

  private JsonNode pushChanges(
      UserSession session, UUID householdId, List<Map<String, Object>> changes) throws Exception {
    MvcResult result =
        postJson(pushUrl(householdId), session, Map.of("changes", changes))
            .andExpect(status().isOk())
            .andReturn();
    return objectMapper.readTree(result.getResponse().getContentAsString());
  }

  private Map<String, Object> change(String entity, UUID id, String operation, Object payload) {
    Map<String, Object> change = new LinkedHashMap<>();
    change.put("entity", entity);
    change.put("id", id);
    change.put("operation", operation);
    change.put("payload", payload);
    return change;
  }

  private Map<String, Object> movementPayload(
      UUID itemId,
      String type,
      Object quantityDelta,
      String fromLocation,
      String toLocation,
      String reason) {
    Map<String, Object> payload = new HashMap<>();
    payload.put("itemId", itemId);
    payload.put("type", type);
    if (quantityDelta != null) {
      payload.put("quantityDelta", new BigDecimal(quantityDelta.toString()));
    }
    if (fromLocation != null) {
      payload.put("fromLocation", fromLocation);
    }
    if (toLocation != null) {
      payload.put("toLocation", toLocation);
    }
    if (reason != null) {
      payload.put("reason", reason);
    }
    return payload;
  }

  private List<String> entityNames(JsonNode changes) {
    List<String> names = new ArrayList<>();
    for (JsonNode change : changes) {
      names.add(change.get("entity").asText());
    }
    return names;
  }

  private List<String> statuses(JsonNode response) {
    List<String> statuses = new ArrayList<>();
    for (JsonNode result : response.get("results")) {
      statuses.add(result.get("status").asText());
    }
    return statuses;
  }

  private List<String> rowsOf(JsonNode response, int fromInclusive, int toExclusive) {
    List<String> statuses = new ArrayList<>();
    for (int i = fromInclusive; i < toExclusive; i++) {
      statuses.add(response.get("results").get(i).get("status").asText());
    }
    return statuses;
  }

  private JsonNode changeOf(JsonNode pull, String entity, UUID id) {
    for (JsonNode change : pull.get("changes")) {
      if (change.get("entity").asText().equals(entity)
          && change.get("id").asText().equals(id.toString())) {
        return change;
      }
    }
    return null;
  }

  private JsonNode findMovementChange(JsonNode pull, String type, String toLocation) {
    return findChangeByPayload(pull, "inventory_movement", "type", type, "toLocation", toLocation);
  }

  private JsonNode findChangeByPayload(
      JsonNode pull, String entity, String field1, String value1, String field2, String value2) {
    for (JsonNode change : pull.get("changes")) {
      if (!change.get("entity").asText().equals(entity)) {
        continue;
      }
      JsonNode payload = change.get("payload");
      if (payload.has(field1)
          && payload.get(field1).asText().equals(value1)
          && payload.has(field2)
          && payload.get(field2).asText().equals(value2)) {
        return change;
      }
    }
    return null;
  }

  private long distinctIds(JsonNode changes) {
    List<String> ids = new ArrayList<>();
    for (JsonNode change : changes) {
      ids.add(change.get("id").asText());
    }
    return ids.stream().distinct().count();
  }

  private int countProduct(UUID productId) {
    return jdbcTemplate.queryForObject(
        "select count(*) from products where id = ?", Integer.class, productId);
  }

  private int countItem(UUID itemId) {
    return jdbcTemplate.queryForObject(
        "select count(*) from inventory_items where id = ?", Integer.class, itemId);
  }

  private int countMovementById(UUID movementId) {
    return jdbcTemplate.queryForObject(
        "select count(*) from inventory_movements where id = ?", Integer.class, movementId);
  }
}
