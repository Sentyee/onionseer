package io.github.sentyee.despensa.support;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import io.github.sentyee.despensa.inventory.api.InventoryItemResponse;
import io.github.sentyee.despensa.inventory.api.ProductResponse;
import java.math.BigDecimal;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;

/** Utilidades comunes a los tests de integración del inventario (tramo 1c). */
public abstract class InventoryTestSupport extends IntegrationTestSupport {

  protected ResultActions putJson(String url, UserSession session, Object body) throws Exception {
    return mockMvc.perform(
        put(url)
            .header("Authorization", bearer(session.accessToken()))
            .contentType(MediaType.APPLICATION_JSON)
            .content(objectMapper.writeValueAsString(body)));
  }

  protected ResultActions postJson(String url, UserSession session, Object body) throws Exception {
    return mockMvc.perform(
        post(url)
            .header("Authorization", bearer(session.accessToken()))
            .contentType(MediaType.APPLICATION_JSON)
            .content(objectMapper.writeValueAsString(body)));
  }

  protected ResultActions postNoBody(String url, UserSession session) throws Exception {
    return mockMvc.perform(post(url).header("Authorization", bearer(session.accessToken())));
  }

  protected JsonNode getTree(String url, UserSession session) throws Exception {
    MvcResult result =
        mockMvc
            .perform(get(url).header("Authorization", bearer(session.accessToken())))
            .andExpect(status().isOk())
            .andReturn();
    return objectMapper.readTree(result.getResponse().getContentAsString());
  }

  protected String productsUrl(UUID householdId, UUID productId) {
    return "/api/v1/households/" + householdId + "/products/" + productId;
  }

  protected String productsUrl(UUID householdId) {
    return "/api/v1/households/" + householdId + "/products";
  }

  protected String itemsUrl(UUID householdId, UUID itemId) {
    return "/api/v1/households/" + householdId + "/items/" + itemId;
  }

  protected String itemsUrl(UUID householdId) {
    return "/api/v1/households/" + householdId + "/items";
  }

  protected Map<String, Object> productBody(String name) {
    Map<String, Object> body = new HashMap<>();
    body.put("name", name);
    body.put("defaultUnit", "UNIT");
    body.put("isPriority", false);
    return body;
  }

  protected Map<String, Object> ingredientBody(UUID productId, Object quantity, String location) {
    Map<String, Object> body = new HashMap<>();
    body.put("productId", productId);
    body.put("kind", "INGREDIENT");
    body.put("quantity", new BigDecimal(quantity.toString()));
    body.put("unit", "UNIT");
    body.put("location", location);
    body.put("state", "SEALED");
    return body;
  }

  protected ProductResponse createProduct(UserSession session, UUID householdId, String name)
      throws Exception {
    UUID productId = UUID.randomUUID();
    MvcResult result =
        putJson(productsUrl(householdId, productId), session, productBody(name))
            .andExpect(status().isOk())
            .andReturn();
    return parse(result, ProductResponse.class);
  }

  protected InventoryItemResponse createIngredientItem(
      UserSession session, UUID householdId, UUID productId, Object quantity, String location)
      throws Exception {
    UUID itemId = UUID.randomUUID();
    MvcResult result =
        putJson(
                itemsUrl(householdId, itemId),
                session,
                ingredientBody(productId, quantity, location))
            .andExpect(status().isOk())
            .andReturn();
    return parse(result, InventoryItemResponse.class);
  }

  protected int countMovements(UUID itemId) {
    return jdbcTemplate.queryForObject(
        "select count(*) from inventory_movements where item_id = ?", Integer.class, itemId);
  }
}
