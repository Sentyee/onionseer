package io.github.sentyee.despensa.inventory.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import io.github.sentyee.despensa.households.api.HouseholdResponse;
import io.github.sentyee.despensa.inventory.domain.ExpirySource;
import io.github.sentyee.despensa.inventory.domain.ItemKind;
import io.github.sentyee.despensa.inventory.domain.ItemState;
import io.github.sentyee.despensa.inventory.domain.Location;
import io.github.sentyee.despensa.support.InventoryTestSupport;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MvcResult;

class InventoryItemIntegrationTest extends InventoryTestSupport {

  @Test
  void upsertCreatesAddMovementAndIsIdempotent() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");
    ProductResponse product = createProduct(ana, casa.id(), "Leche");
    UUID itemId = UUID.randomUUID();

    Map<String, Object> body = ingredientBody(product.id(), "1.5", "FRIDGE");
    body.put("unit", "L");
    body.put("purchasedOn", "2026-01-01");
    body.put("expiresOn", "2026-01-10");
    body.put("expirySource", "RULE");
    body.put("openedAt", "2026-01-02T08:30:00Z");
    body.put("thawedAt", "2026-01-03T09:00:00Z");

    MvcResult createdResult =
        putJson(itemsUrl(casa.id(), itemId), ana, body).andExpect(status().isOk()).andReturn();
    InventoryItemResponse created = parse(createdResult, InventoryItemResponse.class);
    assertThat(created.id()).isEqualTo(itemId);
    assertThat(created.productId()).isEqualTo(product.id());
    assertThat(created.kind()).isEqualTo(ItemKind.INGREDIENT);
    assertThat(created.quantity()).isEqualByComparingTo("1.5");
    assertThat(created.unit().name()).isEqualTo("L");
    assertThat(created.location()).isEqualTo(Location.FRIDGE);
    assertThat(created.state()).isEqualTo(ItemState.SEALED);
    assertThat(created.purchasedOn()).isEqualTo(LocalDate.parse("2026-01-01"));
    assertThat(created.expiresOn()).isEqualTo(LocalDate.parse("2026-01-10"));
    assertThat(created.expirySource()).isEqualTo(ExpirySource.RULE);
    assertThat(created.openedAt()).isEqualTo(java.time.Instant.parse("2026-01-02T08:30:00Z"));
    assertThat(created.thawedAt()).isEqualTo(java.time.Instant.parse("2026-01-03T09:00:00Z"));
    assertThat(created.locationSince()).isNotNull();
    assertThat(created.createdAt()).isNotNull();
    assertThat(created.deletedAt()).isNull();
    assertThat(countMovements(itemId)).isEqualTo(1);

    String updatedAtBefore =
        getTree(itemsUrl(casa.id()), ana).get("content").get(0).get("updatedAt").asText();

    // Reintentar exactamente el mismo PUT no duplica el alta ni genera otro movimiento.
    putJson(itemsUrl(casa.id(), itemId), ana, body).andExpect(status().isOk());
    assertThat(countMovements(itemId)).isEqualTo(1);
    String updatedAtAfter =
        getTree(itemsUrl(casa.id()), ana).get("content").get(0).get("updatedAt").asText();
    assertThat(updatedAtAfter).isEqualTo(updatedAtBefore);

    // Una edición real cambia cantidad y ubicación y deja un movimiento ADJUST.
    body.put("quantity", new BigDecimal("2.5"));
    body.put("location", "PANTRY");
    MvcResult updatedResult =
        putJson(itemsUrl(casa.id(), itemId), ana, body).andExpect(status().isOk()).andReturn();
    InventoryItemResponse updated = parse(updatedResult, InventoryItemResponse.class);
    assertThat(updated.quantity()).isEqualByComparingTo("2.5");
    assertThat(updated.location()).isEqualTo(Location.PANTRY);
    assertThat(countMovements(itemId)).isEqualTo(2);

    JsonNode movements = getTree(itemsUrl(casa.id(), itemId) + "/movements", ana);
    assertThat(movements.get("totalElements").asInt()).isEqualTo(2);
    JsonNode latest = movements.get("content").get(0);
    assertThat(latest.get("type").asText()).isEqualTo("ADJUST");
    assertThat(latest.get("quantityDelta").decimalValue()).isEqualByComparingTo("1");
    assertThat(latest.get("fromLocation").asText()).isEqualTo("FRIDGE");
    assertThat(latest.get("toLocation").asText()).isEqualTo("PANTRY");
    assertThat(latest.get("userId").asText()).isEqualTo(ana.id().toString());

    JsonNode first = movements.get("content").get(1);
    assertThat(first.get("type").asText()).isEqualTo("ADD");
    assertThat(first.get("quantityDelta").decimalValue()).isEqualByComparingTo("1.5");
    assertThat(first.get("toLocation").asText()).isEqualTo("FRIDGE");

    // El borrado es lógico: desaparece del listado pero el historial sigue consultable.
    mockMvc
        .perform(
            delete(itemsUrl(casa.id(), itemId)).header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNoContent());
    assertThat(getTree(itemsUrl(casa.id()), ana).get("totalElements").asInt()).isZero();
    assertThat(countMovements(itemId)).isEqualTo(2);
    assertThat(
            jdbcTemplate.queryForObject(
                "select count(*) from inventory_items where id = ? and deleted_at is not null",
                Integer.class,
                itemId))
        .isEqualTo(1);

    // Tampoco se resucita por PUT.
    putJson(itemsUrl(casa.id(), itemId), ana, body).andExpect(status().isNotFound());
  }

  @Test
  void itemValidationRejectsIncoherentData() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");
    ProductResponse product = createProduct(ana, casa.id(), "Leche");

    UserSession beto = registerUser();
    HouseholdResponse casaBeto = createHousehold(beto, "Casa de Beto");
    ProductResponse foreignProduct = createProduct(beto, casaBeto.id(), "Pan");

    // Ingrediente sin producto.
    Map<String, Object> noProduct = ingredientBody(product.id(), "1", "PANTRY");
    noProduct.remove("productId");
    putJson(itemsUrl(casa.id(), UUID.randomUUID()), ana, noProduct)
        .andExpect(status().isBadRequest());

    // Plato preparado con producto.
    Map<String, Object> dishWithProduct = ingredientBody(product.id(), "1", "PANTRY");
    dishWithProduct.put("kind", "PREPARED_DISH");
    putJson(itemsUrl(casa.id(), UUID.randomUUID()), ana, dishWithProduct)
        .andExpect(status().isBadRequest());

    // Cantidad no positiva.
    putJson(
            itemsUrl(casa.id(), UUID.randomUUID()),
            ana,
            ingredientBody(product.id(), "0", "PANTRY"))
        .andExpect(status().isBadRequest());
    Map<String, Object> noQuantity = ingredientBody(product.id(), "1", "PANTRY");
    noQuantity.remove("quantity");
    putJson(itemsUrl(casa.id(), UUID.randomUUID()), ana, noQuantity)
        .andExpect(status().isBadRequest());

    // expiry_source y expires_on van juntos.
    Map<String, Object> expiryOnly = ingredientBody(product.id(), "1", "PANTRY");
    expiryOnly.put("expiresOn", "2026-01-10");
    putJson(itemsUrl(casa.id(), UUID.randomUUID()), ana, expiryOnly)
        .andExpect(status().isBadRequest());

    Map<String, Object> sourceOnly = ingredientBody(product.id(), "1", "PANTRY");
    sourceOnly.put("expirySource", "RULE");
    putJson(itemsUrl(casa.id(), UUID.randomUUID()), ana, sourceOnly)
        .andExpect(status().isBadRequest());

    // Caducidad anterior a la compra o fuera de rango.
    Map<String, Object> beforePurchase = ingredientBody(product.id(), "1", "PANTRY");
    beforePurchase.put("purchasedOn", "2026-02-01");
    beforePurchase.put("expiresOn", "2026-01-01");
    beforePurchase.put("expirySource", "RULE");
    putJson(itemsUrl(casa.id(), UUID.randomUUID()), ana, beforePurchase)
        .andExpect(status().isBadRequest());

    Map<String, Object> tooOld = ingredientBody(product.id(), "1", "PANTRY");
    tooOld.put("expiresOn", "1999-12-31");
    tooOld.put("expirySource", "USER");
    putJson(itemsUrl(casa.id(), UUID.randomUUID()), ana, tooOld).andExpect(status().isBadRequest());

    Map<String, Object> tooFar = ingredientBody(product.id(), "1", "PANTRY");
    tooFar.put("expiresOn", LocalDate.now().plusYears(51).toString());
    tooFar.put("expirySource", "USER");
    putJson(itemsUrl(casa.id(), UUID.randomUUID()), ana, tooFar).andExpect(status().isBadRequest());

    // Instantes de apertura/descongelación fuera de rango: 400.
    Map<String, Object> oldOpenedAt = ingredientBody(product.id(), "1", "PANTRY");
    oldOpenedAt.put("openedAt", "1999-12-31T23:59:59Z");
    putJson(itemsUrl(casa.id(), UUID.randomUUID()), ana, oldOpenedAt)
        .andExpect(status().isBadRequest());
    Map<String, Object> farThawedAt = ingredientBody(product.id(), "1", "PANTRY");
    farThawedAt.put(
        "thawedAt", java.time.Instant.now().plusSeconds(60L * 60 * 24 * 365 * 51).toString());
    putJson(itemsUrl(casa.id(), UUID.randomUUID()), ana, farThawedAt)
        .andExpect(status().isBadRequest());

    // recipeRef y portions no aplican a ingredientes.
    Map<String, Object> ingredientWithRecipe = ingredientBody(product.id(), "1", "PANTRY");
    ingredientWithRecipe.put("recipeRef", "tortilla");
    putJson(itemsUrl(casa.id(), UUID.randomUUID()), ana, ingredientWithRecipe)
        .andExpect(status().isBadRequest());

    // Producto de otro hogar: 404, no se revela que existe.
    putJson(
            itemsUrl(casa.id(), UUID.randomUUID()),
            ana,
            ingredientBody(foreignProduct.id(), "1", "PANTRY"))
        .andExpect(status().isNotFound());

    // Producto borrado: 404.
    ProductResponse deletedProduct = createProduct(ana, casa.id(), "Borrado");
    mockMvc
        .perform(
            delete(productsUrl(casa.id(), deletedProduct.id()))
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNoContent());
    putJson(
            itemsUrl(casa.id(), UUID.randomUUID()),
            ana,
            ingredientBody(deletedProduct.id(), "1", "PANTRY"))
        .andExpect(status().isNotFound());

    // Valor de enum inválido: 400 por cuerpo mal formado.
    Map<String, Object> badKind = ingredientBody(product.id(), "1", "PANTRY");
    badKind.put("kind", "SNACK");
    putJson(itemsUrl(casa.id(), UUID.randomUUID()), ana, badKind)
        .andExpect(status().isBadRequest());

    // Un plato preparado válido sí se acepta, sin producto y con receta/raciones.
    Map<String, Object> dish = new HashMap<>();
    dish.put("kind", "PREPARED_DISH");
    dish.put("quantity", 4);
    dish.put("unit", "UNIT");
    dish.put("location", "FRIDGE");
    dish.put("state", "SEALED");
    dish.put("recipeRef", "tortilla");
    dish.put("portions", 4);
    MvcResult dishResult =
        putJson(itemsUrl(casa.id(), UUID.randomUUID()), ana, dish)
            .andExpect(status().isOk())
            .andReturn();
    InventoryItemResponse prepared = parse(dishResult, InventoryItemResponse.class);
    assertThat(prepared.kind()).isEqualTo(ItemKind.PREPARED_DISH);
    assertThat(prepared.productId()).isNull();
    assertThat(prepared.recipeRef()).isEqualTo("tortilla");
    assertThat(prepared.portions()).isEqualTo(4);

    assertThat(
            jdbcTemplate.queryForObject(
                "select count(*) from inventory_items where household_id = ?",
                Integer.class,
                casa.id()))
        .isEqualTo(1);
  }

  @Test
  void listsItemsWithFiltersAndPagination() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");
    ProductResponse milk = createProduct(ana, casa.id(), "Leche");
    ProductResponse apple = createProduct(ana, casa.id(), "Manzana");

    Map<String, Object> milkItem = ingredientBody(milk.id(), "2", "FRIDGE");
    milkItem.put("unit", "L");
    milkItem.put("expiresOn", "2026-06-01");
    milkItem.put("expirySource", "RULE");
    putJson(itemsUrl(casa.id(), UUID.randomUUID()), ana, milkItem).andExpect(status().isOk());

    Map<String, Object> appleItem = ingredientBody(apple.id(), "3", "PANTRY");
    appleItem.put("expiresOn", "2026-05-01");
    appleItem.put("expirySource", "RULE");
    putJson(itemsUrl(casa.id(), UUID.randomUUID()), ana, appleItem).andExpect(status().isOk());

    Map<String, Object> dish = new HashMap<>();
    dish.put("kind", "PREPARED_DISH");
    dish.put("quantity", 4);
    dish.put("unit", "UNIT");
    dish.put("location", "FRIDGE");
    dish.put("state", "OPENED");
    dish.put("expiresOn", "2026-04-01");
    dish.put("expirySource", "RULE");
    dish.put("recipeRef", "tortilla");
    dish.put("portions", 4);
    putJson(itemsUrl(casa.id(), UUID.randomUUID()), ana, dish).andExpect(status().isOk());

    getRequest(ana, casa.id(), Map.of()).andExpect(jsonPath("$.totalElements").value(3));
    getRequest(ana, casa.id(), Map.of("location", "FRIDGE"))
        .andExpect(jsonPath("$.totalElements").value(2));
    getRequest(ana, casa.id(), Map.of("state", "OPENED"))
        .andExpect(jsonPath("$.totalElements").value(1))
        .andExpect(jsonPath("$.content[0].kind").value("PREPARED_DISH"));
    getRequest(ana, casa.id(), Map.of("kind", "PREPARED_DISH"))
        .andExpect(jsonPath("$.totalElements").value(1));
    getRequest(ana, casa.id(), Map.of("expiringBefore", "2026-05-15"))
        .andExpect(jsonPath("$.totalElements").value(2));
    getRequest(ana, casa.id(), Map.of("q", "lech"))
        .andExpect(jsonPath("$.totalElements").value(1))
        .andExpect(jsonPath("$.content[0].productId").value(milk.id().toString()));
    getRequest(ana, casa.id(), Map.of("q", "MANZ"))
        .andExpect(jsonPath("$.totalElements").value(1))
        .andExpect(jsonPath("$.content[0].productId").value(apple.id().toString()));
    getRequest(ana, casa.id(), Map.of("q", "tortilla"))
        .andExpect(jsonPath("$.totalElements").value(1))
        .andExpect(jsonPath("$.content[0].recipeRef").value("tortilla"));

    getRequest(ana, casa.id(), Map.of("page", "0", "size", "2"))
        .andExpect(jsonPath("$.totalElements").value(3))
        .andExpect(jsonPath("$.totalPages").value(2))
        .andExpect(jsonPath("$.content.length()").value(2));
    getRequest(ana, casa.id(), Map.of("page", "1", "size", "2"))
        .andExpect(jsonPath("$.content.length()").value(1));
  }

  @Test
  void otherHouseholdGetsNotFoundAndMemberCanManageItems() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");
    ProductResponse product = createProduct(ana, casa.id(), "Leche");
    InventoryItemResponse item = createIngredientItem(ana, casa.id(), product.id(), "2", "FRIDGE");

    UserSession beto = registerUser();
    HouseholdResponse casaBeto = createHousehold(beto, "Casa de Beto");
    ProductResponse betoProduct = createProduct(beto, casaBeto.id(), "Pan");

    mockMvc
        .perform(get(itemsUrl(casa.id())).header("Authorization", bearer(beto.accessToken())))
        .andExpect(status().isNotFound());
    putJson(
            itemsUrl(casa.id(), UUID.randomUUID()),
            beto,
            ingredientBody(product.id(), "1", "PANTRY"))
        .andExpect(status().isNotFound());
    mockMvc
        .perform(
            delete(itemsUrl(casa.id(), item.id()))
                .header("Authorization", bearer(beto.accessToken())))
        .andExpect(status().isNotFound());
    postJson(itemsUrl(casa.id(), item.id()) + "/consume", beto, Map.of("quantity", 1))
        .andExpect(status().isNotFound());
    postJson(itemsUrl(casa.id(), item.id()) + "/move", beto, Map.of("toLocation", "PANTRY"))
        .andExpect(status().isNotFound());
    mockMvc
        .perform(
            get(itemsUrl(casa.id(), item.id()) + "/movements")
                .header("Authorization", bearer(beto.accessToken())))
        .andExpect(status().isNotFound());

    // Usar el id de un lote ajeno bajo el propio hogar también es 404.
    putJson(
            itemsUrl(casaBeto.id(), item.id()),
            beto,
            ingredientBody(betoProduct.id(), "1", "PANTRY"))
        .andExpect(status().isNotFound());
    assertThat(getTree(itemsUrl(casa.id()), ana).get("totalElements").asInt()).isEqualTo(1);
    assertThat(countMovements(item.id())).isEqualTo(1);

    // Un MEMBER del hogar sí puede dar de alta y editar lotes.
    addMember(ana, casa.id(), beto);
    InventoryItemResponse memberItem =
        createIngredientItem(beto, casa.id(), product.id(), "1", "PANTRY");
    postJson(itemsUrl(casa.id(), memberItem.id()) + "/consume", beto, Map.of("quantity", 1))
        .andExpect(status().isOk());
    assertThat(getTree(itemsUrl(casa.id()), ana).get("totalElements").asInt()).isEqualTo(1);
  }

  private org.springframework.test.web.servlet.ResultActions getRequest(
      UserSession session, UUID householdId, Map<String, String> params) throws Exception {
    var request = get(itemsUrl(householdId)).header("Authorization", bearer(session.accessToken()));
    for (Map.Entry<String, String> entry : params.entrySet()) {
      request.param(entry.getKey(), entry.getValue());
    }
    return mockMvc.perform(request).andExpect(status().isOk());
  }
}
