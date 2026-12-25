package io.github.sentyee.despensa.shopping.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import io.github.sentyee.despensa.households.api.HouseholdResponse;
import io.github.sentyee.despensa.support.InventoryTestSupport;
import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class DietSuggestionShoppingIntegrationTest extends InventoryTestSupport {

  @Test
  void syncAcceptsDietSuggestionOncePerProductOrNormalizedNameAndRestEditConvertsToManual()
      throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");

    // Alta de sugerencia sin producto por sync.
    UUID suggestionId = UUID.randomUUID();
    JsonNode created =
        pushChanges(
            ana,
            casa.id(),
            List.of(
                change(
                    "shopping_item",
                    suggestionId,
                    "UPSERT",
                    payload(null, "Aguacate", "2", "UNIT", "DIET_SUGGESTION", "PENDING"))));
    assertThat(created.get("results").get(0).get("status").asText()).isEqualTo("APPLIED");
    assertThat(
            jdbcTemplate.queryForObject(
                "select source from shopping_items where id = ?", String.class, suggestionId))
        .isEqualTo("DIET_SUGGESTION");

    // Otra sugerencia sin producto con el mismo nombre normalizado (mayúsculas/espacios): rechazo.
    UUID duplicateNameId = UUID.randomUUID();
    JsonNode duplicateName =
        pushChanges(
            ana,
            casa.id(),
            List.of(
                change(
                    "shopping_item",
                    duplicateNameId,
                    "UPSERT",
                    payload(null, "  AGUACATE ", "1", "UNIT", "DIET_SUGGESTION", "PENDING"))));
    assertThat(duplicateName.get("results").get(0).get("status").asText()).isEqualTo("REJECTED");
    assertThat(duplicateName.get("results").get(0).get("reason").asText())
        .isEqualTo("SHOPPING_ITEM_DUPLICATE");
    assertThat(
            jdbcTemplate.queryForObject(
                "select count(*) from shopping_items where id = ?", Integer.class, duplicateNameId))
        .isZero();

    // Editar por sync una sugerencia manteniendo source DIET_SUGGESTION también la pasa a MANUAL.
    UUID syncEditableId = UUID.randomUUID();
    pushChanges(
        ana,
        casa.id(),
        List.of(
            change(
                "shopping_item",
                syncEditableId,
                "UPSERT",
                payload(null, "Tomate", "2", "KG", "DIET_SUGGESTION", "PENDING"))));
    JsonNode syncEdited =
        pushChanges(
            ana,
            casa.id(),
            List.of(
                change(
                    "shopping_item",
                    syncEditableId,
                    "UPSERT",
                    payload(null, "Tomate rama", "3", "KG", "DIET_SUGGESTION", "PENDING"))));
    assertThat(syncEdited.get("results").get(0).get("status").asText()).isEqualTo("APPLIED");
    assertThat(
            jdbcTemplate.queryForObject(
                "select source || '|' || name from shopping_items where id = ?",
                String.class,
                syncEditableId))
        .isEqualTo("MANUAL|Tomate rama");

    // Sugerencia vinculada a un producto existente y duplicado pendiente del mismo producto.
    UUID productId = UUID.randomUUID();
    putJson(productsUrl(casa.id(), productId), ana, productBody("Pan")).andExpect(status().isOk());
    UUID linkedId = UUID.randomUUID();
    JsonNode linked =
        pushChanges(
            ana,
            casa.id(),
            List.of(
                change(
                    "shopping_item",
                    linkedId,
                    "UPSERT",
                    payload(productId, "Pan", "1", "UNIT", "DIET_SUGGESTION", "PENDING"))));
    assertThat(linked.get("results").get(0).get("status").asText()).isEqualTo("APPLIED");
    UUID duplicateProductId = UUID.randomUUID();
    JsonNode duplicateProduct =
        pushChanges(
            ana,
            casa.id(),
            List.of(
                change(
                    "shopping_item",
                    duplicateProductId,
                    "UPSERT",
                    payload(productId, "Pan", "1", "UNIT", "DIET_SUGGESTION", "PENDING"))));
    assertThat(duplicateProduct.get("results").get(0).get("status").asText()).isEqualTo("REJECTED");
    assertThat(duplicateProduct.get("results").get(0).get("reason").asText())
        .isEqualTo("SHOPPING_ITEM_DUPLICATE");

    // Editar la sugerencia de Aguacate por REST la convierte en MANUAL y actualiza detalles.
    putJson(shoppingUrl(casa.id(), suggestionId), ana, body(null, "Aguacate maduro", "3", "UNIT"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.source").value("MANUAL"))
        .andExpect(jsonPath("$.name").value("Aguacate maduro"))
        .andExpect(jsonPath("$.quantity").value(3));

    // Recalcular no toca las sugerencias de dieta.
    postJson(refreshUrl(casa.id()), ana, Map.of()).andExpect(status().isNoContent());
    assertThat(
            jdbcTemplate.queryForObject(
                "select source || '|' || name || '|' || quantity from shopping_items where id = ?",
                String.class,
                suggestionId))
        .isEqualTo("MANUAL|Aguacate maduro|3.000");

    // Comprar una sugerencia vinculada a producto la marca BOUGHT sin recrear automáticos.
    UUID lotId = UUID.randomUUID();
    postJson(
            shoppingUrl(casa.id(), linkedId) + "/buy",
            ana,
            Map.of("itemId", lotId, "quantity", new BigDecimal("1"), "location", "PANTRY"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("BOUGHT"));
    assertThat(
            jdbcTemplate.queryForObject(
                "select count(*) from inventory_items where id = ?", Integer.class, lotId))
        .isEqualTo(1);
    assertThat(
            jdbcTemplate.queryForObject(
                "select count(*) from shopping_items where household_id = ? and source = 'AUTO_PRIORITY'",
                Integer.class,
                casa.id()))
        .isZero();
    JsonNode pending = listPending(ana, casa.id());
    assertThat(pending.get("totalElements").asInt()).isEqualTo(2);
    assertThat(pending.get("content").findValuesAsText("id"))
        .contains(suggestionId.toString(), syncEditableId.toString());
    assertThat(pending.get("content").findValuesAsText("source")).containsOnly("MANUAL");
  }

  private String shoppingUrl(UUID householdId, UUID itemId) {
    return "/api/v1/households/" + householdId + "/shopping-items/" + itemId;
  }

  private String shoppingUrl(UUID householdId) {
    return "/api/v1/households/" + householdId + "/shopping-items";
  }

  private String refreshUrl(UUID householdId) {
    return "/api/v1/households/" + householdId + "/shopping/refresh";
  }

  private JsonNode listPending(UserSession session, UUID householdId) throws Exception {
    return getTree(shoppingUrl(householdId) + "?status=PENDING", session);
  }

  private Map<String, Object> body(UUID productId, String name, Object quantity, String unit) {
    Map<String, Object> body = new LinkedHashMap<>();
    if (productId != null) {
      body.put("productId", productId);
    }
    body.put("name", name);
    body.put("quantity", new BigDecimal(quantity.toString()));
    body.put("unit", unit);
    return body;
  }

  private Map<String, Object> payload(
      UUID productId, String name, Object quantity, String unit, String source, String status) {
    Map<String, Object> payload = body(productId, name, quantity, unit);
    payload.put("source", source);
    payload.put("status", status);
    return payload;
  }

  private JsonNode pushChanges(
      UserSession session, UUID householdId, List<Map<String, Object>> changes) throws Exception {
    Map<String, Object> request = new LinkedHashMap<>();
    request.put("changes", changes);
    return objectMapper.readTree(
        postJson("/api/v1/households/" + householdId + "/sync/push", session, request)
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString());
  }

  private Map<String, Object> change(String entity, UUID id, String operation, Object payload) {
    Map<String, Object> change = new LinkedHashMap<>();
    change.put("entity", entity);
    change.put("id", id);
    change.put("operation", operation);
    change.put("payload", payload);
    return change;
  }
}
