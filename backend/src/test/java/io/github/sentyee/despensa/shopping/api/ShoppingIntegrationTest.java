package io.github.sentyee.despensa.shopping.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import io.github.sentyee.despensa.households.api.HouseholdResponse;
import io.github.sentyee.despensa.inventory.api.InventoryItemResponse;
import io.github.sentyee.despensa.inventory.api.ProductResponse;
import io.github.sentyee.despensa.support.InventoryTestSupport;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MvcResult;

class ShoppingIntegrationTest extends InventoryTestSupport {

  // ---------------------------------------------------------------------------
  // Automáticos, stock exacto por unidad y refresh
  // ---------------------------------------------------------------------------

  @Test
  void automaticItemUsesExactUnitStockAcrossLocationsAndRefreshIsIdempotent() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");
    UUID productId = UUID.randomUUID();
    putJson(productsUrl(casa.id(), productId), ana, priorityProductBody("Leche", "L", "2"))
        .andExpect(status().isOk());

    // Crear el producto prioritario ya genera el automático por el déficit completo.
    JsonNode initialList = listShopping(ana, casa.id(), null);
    assertThat(initialList.get("totalElements").asInt()).isEqualTo(1);
    JsonNode auto = initialList.get("content").get(0);
    UUID autoId = UUID.fromString(auto.get("id").asText());
    assertThat(auto.get("productId").asText()).isEqualTo(productId.toString());
    assertThat(auto.get("name").asText()).isEqualTo("Leche");
    assertThat(auto.get("quantity").decimalValue()).isEqualByComparingTo("2");
    assertThat(auto.get("unit").asText()).isEqualTo("L");
    assertThat(auto.get("source").asText()).isEqualTo("AUTO_PRIORITY");
    assertThat(auto.get("status").asText()).isEqualTo("PENDING");
    assertThat(auto.get("addedBy").asText()).isEqualTo(ana.id().toString());
    assertThat(auto.get("boughtAt").isNull()).isTrue();

    // 0.5 L en nevera reduce el déficit conservando el UUID del automático.
    createIngredientItemWithUnit(ana, casa.id(), productId, "0.5", "L", "FRIDGE");
    JsonNode afterFirstLot = onlyPending(listShopping(ana, casa.id(), "PENDING"));
    assertThat(afterFirstLot.get("id").asText()).isEqualTo(autoId.toString());
    assertThat(afterFirstLot.get("quantity").decimalValue()).isEqualByComparingTo("1.5");

    // Un lote en otra unidad (ML) no suma: no hay conversiones.
    createIngredientItemWithUnit(ana, casa.id(), productId, "1000", "ML", "PANTRY");
    assertThat(onlyPending(listShopping(ana, casa.id(), null)).get("quantity").decimalValue())
        .isEqualByComparingTo("1.5");

    // Otra ubicación con la unidad exacta sí suma: 0.5 + 0.5 = 1.0 L.
    createIngredientItemWithUnit(ana, casa.id(), productId, "0.5", "L", "FREEZER");
    assertThat(onlyPending(listShopping(ana, casa.id(), null)).get("quantity").decimalValue())
        .isEqualByComparingTo("1.0");

    // Llegar al mínimo borra lógicamente el automático.
    InventoryItemResponse lastLot =
        createIngredientItemWithUnit(ana, casa.id(), productId, "1", "L", "PANTRY");
    assertThat(listShopping(ana, casa.id(), null).get("totalElements").asInt()).isZero();
    assertThat(
            jdbcTemplate.queryForObject(
                "select deleted_at is not null from shopping_items where id = ?",
                Boolean.class,
                autoId))
        .isTrue();

    // Consumir 0.5 L baja el stock a 1.5 y crea un automático nuevo por 0.5.
    postJson(itemsUrl(casa.id(), lastLot.id()) + "/consume", ana, Map.of("quantity", 0.5))
        .andExpect(status().isOk());
    JsonNode recreated = onlyPending(listShopping(ana, casa.id(), null));
    UUID recreatedId = UUID.fromString(recreated.get("id").asText());
    assertThat(recreatedId).isNotEqualTo(autoId);
    assertThat(recreated.get("quantity").decimalValue()).isEqualByComparingTo("0.5");

    // Borrar el automático no lo recrea en el acto; refresh lo recrea y es idempotente.
    mockMvc
        .perform(
            delete(shoppingUrl(casa.id(), recreatedId))
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNoContent());
    assertThat(listShopping(ana, casa.id(), null).get("totalElements").asInt()).isZero();

    postJson(refreshUrl(casa.id()), ana, Map.of()).andExpect(status().isNoContent());
    JsonNode afterRefresh = onlyPending(listShopping(ana, casa.id(), null));
    UUID afterRefreshId = UUID.fromString(afterRefresh.get("id").asText());
    assertThat(afterRefreshId).isNotEqualTo(recreatedId);
    assertThat(afterRefresh.get("quantity").decimalValue()).isEqualByComparingTo("0.5");
    String updatedAt = afterRefresh.get("updatedAt").asText();

    postJson(refreshUrl(casa.id()), ana, Map.of()).andExpect(status().isNoContent());
    JsonNode afterSecondRefresh = onlyPending(listShopping(ana, casa.id(), null));
    assertThat(afterSecondRefresh.get("id").asText()).isEqualTo(afterRefreshId.toString());
    assertThat(afterSecondRefresh.get("updatedAt").asText()).isEqualTo(updatedAt);
    assertThat(
            jdbcTemplate.queryForObject(
                "select count(*) from shopping_items where household_id = ?",
                Integer.class,
                casa.id()))
        .isEqualTo(3); // original borrado + recreado borrado + activo actual
  }

  // ---------------------------------------------------------------------------
  // Manual manda sobre automático y editar un automático lo convierte en MANUAL
  // ---------------------------------------------------------------------------

  @Test
  void manualItemWinsOverAutomaticAndEditingAutomaticConvertsItToManual() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");
    UUID productId = UUID.randomUUID();
    putJson(productsUrl(casa.id(), productId), ana, priorityProductBody("Arroz", "KG", "2"))
        .andExpect(status().isOk());
    JsonNode auto = onlyPending(listShopping(ana, casa.id(), null));
    UUID autoId = UUID.fromString(auto.get("id").asText());

    // Un segundo pendiente del mismo producto es conflicto.
    putJson(
            shoppingUrl(casa.id(), UUID.randomUUID()),
            ana,
            shoppingBody(productId, "Otro arroz", "1", "KG"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.detail").isNotEmpty());

    // Editar el automático lo convierte en MANUAL conservando el UUID y el addedBy.
    MvcResult editedResult =
        putJson(
                shoppingUrl(casa.id(), autoId),
                ana,
                shoppingBody(productId, "  Arroz integral  ", "3", "KG"))
            .andExpect(status().isOk())
            .andReturn();
    ShoppingItemResponse edited = parse(editedResult, ShoppingItemResponse.class);
    assertThat(edited.source().name()).isEqualTo("MANUAL");
    assertThat(edited.name()).isEqualTo("Arroz integral");
    assertThat(edited.quantity()).isEqualByComparingTo("3");
    assertThat(edited.addedBy()).isEqualTo(ana.id());

    // Con stock 1 < mínimo 2, el recálculo no pisa el manual ni crea otro automático.
    createIngredientItemWithUnit(ana, casa.id(), productId, "1", "KG", "PANTRY");
    JsonNode stillManual = onlyPending(listShopping(ana, casa.id(), null));
    assertThat(stillManual.get("source").asText()).isEqualTo("MANUAL");
    assertThat(stillManual.get("quantity").decimalValue()).isEqualByComparingTo("3");
    assertThat(stillManual.get("name").asText()).isEqualTo("Arroz integral");

    // Borrar el manual no recalcula en el acto; refresh sí crea el automático por el déficit.
    mockMvc
        .perform(
            delete(shoppingUrl(casa.id(), autoId))
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNoContent());
    assertThat(listShopping(ana, casa.id(), null).get("totalElements").asInt()).isZero();
    postJson(refreshUrl(casa.id()), ana, Map.of()).andExpect(status().isNoContent());
    JsonNode regenerated = onlyPending(listShopping(ana, casa.id(), null));
    assertThat(regenerated.get("source").asText()).isEqualTo("AUTO_PRIORITY");
    assertThat(regenerated.get("quantity").decimalValue()).isEqualByComparingTo("1");
    assertThat(UUID.fromString(regenerated.get("id").asText())).isNotEqualTo(autoId);
  }

  // ---------------------------------------------------------------------------
  // Compra atómica, producto nuevo, compra parcial y resto pendiente
  // ---------------------------------------------------------------------------

  @Test
  void buyCreatesProductAndItemAtomicallyAndLeavesRemainderAutomatic() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");

    // Ítem manual sin producto.
    UUID manualId = UUID.randomUUID();
    putJson(shoppingUrl(casa.id(), manualId), ana, shoppingBody(null, "Pan artesano", "2", "UNIT"))
        .andExpect(status().isOk());
    assertThat(listShopping(ana, casa.id(), null).get("totalElements").asInt()).isEqualTo(1);

    UUID newProductId = UUID.randomUUID();
    UUID lotId = UUID.randomUUID();
    Map<String, Object> buyBody = new HashMap<>();
    buyBody.put("itemId", lotId);
    buyBody.put("quantity", new BigDecimal("1.5"));
    buyBody.put("location", "PANTRY");
    buyBody.put("purchasedOn", "2026-02-01");
    buyBody.put("printedExpiry", "2026-02-10");
    buyBody.put("expiresOn", "2026-02-10");
    buyBody.put("expirySource", "RULE");
    buyBody.put(
        "newProduct",
        Map.of("id", newProductId, "name", "Pan", "defaultUnit", "UNIT", "isPriority", false));

    MvcResult boughtResult =
        postJson(shoppingUrl(casa.id(), manualId) + "/buy", ana, buyBody)
            .andExpect(status().isOk())
            .andReturn();
    ShoppingItemResponse bought = parse(boughtResult, ShoppingItemResponse.class);
    assertThat(bought.status().name()).isEqualTo("BOUGHT");
    assertThat(bought.productId()).isEqualTo(newProductId);
    assertThat(bought.unit().name()).isEqualTo("UNIT");
    assertThat(bought.boughtAt()).isNotNull();
    assertThat(bought.boughtBy()).isEqualTo(ana.id());
    assertThat(bought.addedBy()).isEqualTo(ana.id());

    // Producto, lote INGREDIENT SEALED y movimiento ADD creados en la misma transacción.
    assertThat(
            jdbcTemplate.queryForObject(
                "select count(*) from products where id = ? and household_id = ?",
                Integer.class,
                newProductId,
                casa.id()))
        .isEqualTo(1);
    assertThat(
            jdbcTemplate.queryForObject(
                "select kind || '|' || state || '|' || quantity || '|' || unit || '|' || location"
                    + " from inventory_items where id = ? and product_id = ?",
                String.class,
                lotId,
                newProductId))
        .isEqualTo("INGREDIENT|SEALED|1.500|UNIT|PANTRY");
    assertThat(
            jdbcTemplate.queryForObject(
                "select type || '|' || quantity_delta || '|' || user_id"
                    + " from inventory_movements where item_id = ?",
                String.class,
                lotId))
        .isEqualTo("ADD|1.500|" + ana.id());
    assertThat(
            jdbcTemplate.queryForObject(
                "select status || '|' || product_id || '|' || bought_by from shopping_items"
                    + " where id = ?",
                String.class,
                manualId))
        .isEqualTo("BOUGHT|" + newProductId + "|" + ana.id());

    // Por defecto solo pendientes; el comprado se consulta con status=BOUGHT.
    assertThat(listShopping(ana, casa.id(), null).get("totalElements").asInt()).isZero();
    JsonNode boughtList = listShopping(ana, casa.id(), "BOUGHT");
    assertThat(boughtList.get("totalElements").asInt()).isEqualTo(1);
    assertThat(boughtList.get("content").get(0).get("id").asText()).isEqualTo(manualId.toString());

    // Volver a comprarlo es 409 y no añade otro lote ni movimiento.
    postJson(shoppingUrl(casa.id(), manualId) + "/buy", ana, buyBody)
        .andExpect(status().isConflict());
    assertThat(
            jdbcTemplate.queryForObject(
                "select count(*) from inventory_items where household_id = ?",
                Integer.class,
                casa.id()))
        .isEqualTo(1);
    // Un BOUGHT es inmutable: tampoco se edita ni se borra.
    putJson(shoppingUrl(casa.id(), manualId), ana, shoppingBody(null, "Otro nombre", "1", "UNIT"))
        .andExpect(status().isConflict());
    mockMvc
        .perform(
            delete(shoppingUrl(casa.id(), manualId))
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isConflict());

    // Atomicidad: si falla la validación del lote, no queda producto ni ítem creado.
    UUID failingItemId = UUID.randomUUID();
    putJson(shoppingUrl(casa.id(), failingItemId), ana, shoppingBody(null, "Leche", "1", "L"))
        .andExpect(status().isOk());
    UUID rolledBackProductId = UUID.randomUUID();
    UUID rolledBackLotId = UUID.randomUUID();
    Map<String, Object> failingBuy = new HashMap<>();
    failingBuy.put("itemId", rolledBackLotId);
    failingBuy.put("quantity", 1);
    failingBuy.put("location", "FRIDGE");
    failingBuy.put("expiresOn", "2026-03-01"); // sin expirySource: inválido
    failingBuy.put(
        "newProduct",
        Map.of(
            "id", rolledBackProductId, "name", "Leche", "defaultUnit", "L", "isPriority", false));
    postJson(shoppingUrl(casa.id(), failingItemId) + "/buy", ana, failingBuy)
        .andExpect(status().isBadRequest());
    assertThat(
            jdbcTemplate.queryForObject(
                "select count(*) from products where id = ?", Integer.class, rolledBackProductId))
        .isZero();
    assertThat(
            jdbcTemplate.queryForObject(
                "select count(*) from inventory_items where id = ?",
                Integer.class,
                rolledBackLotId))
        .isZero();
    assertThat(
            jdbcTemplate.queryForObject(
                "select status from shopping_items where id = ?", String.class, failingItemId))
        .isEqualTo("PENDING");

    // Compra parcial de un automático: el ítem pasa a BOUGHT y se crea otro automático por el
    // resto que sigue faltando.
    UUID oilProductId = UUID.randomUUID();
    putJson(productsUrl(casa.id(), oilProductId), ana, priorityProductBody("Aceite", "L", "5"))
        .andExpect(status().isOk());
    JsonNode autoOil = findPendingByProduct(listShopping(ana, casa.id(), null), oilProductId);
    UUID autoOilId = UUID.fromString(autoOil.get("id").asText());
    assertThat(autoOil.get("quantity").decimalValue()).isEqualByComparingTo("5");

    UUID oilLotId = UUID.randomUUID();
    MvcResult partialResult =
        postJson(
                shoppingUrl(casa.id(), autoOilId) + "/buy",
                ana,
                Map.of("itemId", oilLotId, "quantity", 3, "location", "PANTRY"))
            .andExpect(status().isOk())
            .andReturn();
    ShoppingItemResponse partial = parse(partialResult, ShoppingItemResponse.class);
    assertThat(partial.status().name()).isEqualTo("BOUGHT");
    assertThat(partial.productId()).isEqualTo(oilProductId);

    JsonNode pendingAfterPartial = listShopping(ana, casa.id(), "PENDING");
    // Queda el manual fallido de Leche y el nuevo automático de Aceite por 2 L.
    assertThat(pendingAfterPartial.get("totalElements").asInt()).isEqualTo(2);
    JsonNode remainder = findPendingByProduct(pendingAfterPartial, oilProductId);
    assertThat(remainder).isNotNull();
    assertThat(remainder.get("source").asText()).isEqualTo("AUTO_PRIORITY");
    assertThat(remainder.get("quantity").decimalValue()).isEqualByComparingTo("2");
    assertThat(UUID.fromString(remainder.get("id").asText())).isNotEqualTo(autoOilId);
    assertThat(
            jdbcTemplate.queryForObject(
                "select quantity from inventory_items where id = ?", BigDecimal.class, oilLotId))
        .isEqualByComparingTo("3");
    assertThat(listShopping(ana, casa.id(), "BOUGHT").get("totalElements").asInt()).isEqualTo(2);
  }

  // ---------------------------------------------------------------------------
  // Cambios REST de inventario y producto disparan el recálculo
  // ---------------------------------------------------------------------------

  @Test
  void restInventoryAndProductChangesRecalculateAutomaticList() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");
    UUID productId = UUID.randomUUID();
    putJson(productsUrl(casa.id(), productId), ana, priorityProductBody("Tomate", "KG", "2"))
        .andExpect(status().isOk());
    UUID autoId =
        UUID.fromString(onlyPending(listShopping(ana, casa.id(), null)).get("id").asText());

    InventoryItemResponse lot =
        createIngredientItemWithUnit(ana, casa.id(), productId, "1", "KG", "PANTRY");
    assertThat(onlyPending(listShopping(ana, casa.id(), null)).get("quantity").decimalValue())
        .isEqualByComparingTo("1");

    // Editar el lote por encima del mínimo cancela el automático.
    Map<String, Object> lotBody = itemBody(productId, "2", "KG", "PANTRY");
    putJson(itemsUrl(casa.id(), lot.id()), ana, lotBody).andExpect(status().isOk());
    assertThat(listShopping(ana, casa.id(), null).get("totalElements").asInt()).isZero();

    // Editarlo de nuevo por debajo del mínimo crea un automático nuevo.
    putJson(itemsUrl(casa.id(), lot.id()), ana, itemBody(productId, "0.5", "KG", "PANTRY"))
        .andExpect(status().isOk());
    JsonNode autoAfterEdit = onlyPending(listShopping(ana, casa.id(), null));
    UUID secondAutoId = UUID.fromString(autoAfterEdit.get("id").asText());
    assertThat(secondAutoId).isNotEqualTo(autoId);
    assertThat(autoAfterEdit.get("quantity").decimalValue()).isEqualByComparingTo("1.5");

    // Descartar reduce el stock y actualiza el automático conservando UUID.
    postJson(
            itemsUrl(casa.id(), lot.id()) + "/discard",
            ana,
            Map.of("quantity", 0.25, "reason", "Golpeado"))
        .andExpect(status().isOk());
    JsonNode afterDiscard = onlyPending(listShopping(ana, casa.id(), null));
    assertThat(afterDiscard.get("id").asText()).isEqualTo(secondAutoId.toString());
    assertThat(afterDiscard.get("quantity").decimalValue()).isEqualByComparingTo("1.75");

    // Borrar el lote dispara recálculo y actualiza el mismo automático.
    mockMvc
        .perform(
            delete(itemsUrl(casa.id(), lot.id()))
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNoContent());
    JsonNode afterDelete = onlyPending(listShopping(ana, casa.id(), null));
    assertThat(afterDelete.get("id").asText()).isEqualTo(secondAutoId.toString());
    assertThat(afterDelete.get("quantity").decimalValue()).isEqualByComparingTo("2");

    // Desmarcar el producto como prioritario cancela el automático.
    putJson(productsUrl(casa.id(), productId), ana, productBody("Tomate"))
        .andExpect(status().isOk());
    assertThat(listShopping(ana, casa.id(), null).get("totalElements").asInt()).isZero();

    // Volver a marcarlo prioritario con otro mínimo crea un automático nuevo.
    putJson(productsUrl(casa.id(), productId), ana, priorityProductBody("Tomate", "KG", "1"))
        .andExpect(status().isOk());
    JsonNode reactivated = onlyPending(listShopping(ana, casa.id(), null));
    assertThat(reactivated.get("quantity").decimalValue()).isEqualByComparingTo("1");

    // Cambiar la unidad por defecto del producto actualiza unidad y cantidad del automático.
    putJson(productsUrl(casa.id(), productId), ana, priorityProductBody("Tomate", "G", "1"))
        .andExpect(status().isOk());
    JsonNode changedUnit = onlyPending(listShopping(ana, casa.id(), null));
    assertThat(changedUnit.get("unit").asText()).isEqualTo("G");
    assertThat(changedUnit.get("quantity").decimalValue()).isEqualByComparingTo("1");
    assertThat(changedUnit.get("id").asText()).isEqualTo(reactivated.get("id").asText());

    // Un lote en G llega al mínimo y cancela; borrarlo lo vuelve a crear; borrar el producto
    // (sin lotes activos) cancela el automático pendiente.
    InventoryItemResponse gramLot =
        createIngredientItemWithUnit(ana, casa.id(), productId, "1", "G", "PANTRY");
    assertThat(listShopping(ana, casa.id(), null).get("totalElements").asInt()).isZero();
    mockMvc
        .perform(
            delete(itemsUrl(casa.id(), gramLot.id()))
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNoContent());
    assertThat(listShopping(ana, casa.id(), null).get("totalElements").asInt()).isEqualTo(1);
    mockMvc
        .perform(
            delete(productsUrl(casa.id(), productId))
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNoContent());
    assertThat(listShopping(ana, casa.id(), null).get("totalElements").asInt()).isZero();
  }

  // ---------------------------------------------------------------------------
  // Validaciones, 404 entre hogares y permisos de MEMBER
  // ---------------------------------------------------------------------------

  @Test
  void validationCrossHouseholdNotFoundAndMemberPermissions() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");
    UUID productId = UUID.randomUUID();
    putJson(productsUrl(casa.id(), productId), ana, priorityProductBody("Leche", "L", "2"))
        .andExpect(status().isOk());
    UUID autoId =
        UUID.fromString(onlyPending(listShopping(ana, casa.id(), null)).get("id").asText());

    UserSession beto = registerUser();
    HouseholdResponse casaBeto = createHousehold(beto, "Casa de Beto");
    UUID manualBetoId = UUID.randomUUID();
    putJson(
            shoppingUrl(casaBeto.id(), manualBetoId),
            beto,
            shoppingBody(null, "Pan de Beto", "1", "UNIT"))
        .andExpect(status().isOk());
    ProductResponse betoProduct = createProduct(beto, casaBeto.id(), "Pan");

    // Un no miembro recibe 404 en todos los endpoints del hogar ajeno.
    mockMvc
        .perform(
            org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get(
                    shoppingUrl(casa.id()))
                .header("Authorization", bearer(beto.accessToken())))
        .andExpect(status().isNotFound());
    putJson(
            shoppingUrl(casa.id(), UUID.randomUUID()),
            beto,
            shoppingBody(null, "Intruso", "1", "UNIT"))
        .andExpect(status().isNotFound());
    mockMvc
        .perform(
            delete(shoppingUrl(casa.id(), autoId))
                .header("Authorization", bearer(beto.accessToken())))
        .andExpect(status().isNotFound());
    postJson(
            shoppingUrl(casa.id(), autoId) + "/buy",
            beto,
            Map.of("itemId", UUID.randomUUID(), "quantity", 1, "location", "FRIDGE"))
        .andExpect(status().isNotFound());
    postJson(refreshUrl(casa.id()), beto, Map.of()).andExpect(status().isNotFound());

    // Un id de ítem ajeno bajo el propio hogar también es 404; un producto ajeno al crear es 404.
    putJson(
            shoppingUrl(casaBeto.id(), manualBetoId),
            beto,
            shoppingBody(null, "Editado", "2", "UNIT"))
        .andExpect(status().isOk());
    UUID foreignItemInAna = manualBetoId;
    putJson(
            shoppingUrl(casa.id(), foreignItemInAna),
            ana,
            shoppingBody(null, "Intruso", "1", "UNIT"))
        .andExpect(status().isNotFound());
    putJson(
            shoppingUrl(casa.id(), UUID.randomUUID()),
            ana,
            shoppingBody(betoProduct.id(), "Pan ajeno", "1", "UNIT"))
        .andExpect(status().isNotFound());

    // Validaciones de alta manual.
    putJson(shoppingUrl(casa.id(), UUID.randomUUID()), ana, shoppingBody(null, "   ", "1", "UNIT"))
        .andExpect(status().isBadRequest());
    putJson(
            shoppingUrl(casa.id(), UUID.randomUUID()),
            ana,
            shoppingBody(null, "Cantidad cero", "0", "UNIT"))
        .andExpect(status().isBadRequest());
    putJson(
            shoppingUrl(casa.id(), UUID.randomUUID()),
            ana,
            shoppingBody(productId, "Unidad incorrecta", "1", "UNIT"))
        .andExpect(status().isBadRequest());

    // Validaciones de compra.
    Map<String, Object> bothProducts = new HashMap<>();
    bothProducts.put("itemId", UUID.randomUUID());
    bothProducts.put("quantity", 1);
    bothProducts.put("location", "PANTRY");
    bothProducts.put("productId", productId);
    bothProducts.put(
        "newProduct",
        Map.of("id", UUID.randomUUID(), "name", "Leche", "defaultUnit", "L", "isPriority", false));
    postJson(shoppingUrl(casa.id(), UUID.randomUUID()) + "/buy", ana, bothProducts)
        .andExpect(status().isNotFound()); // el ítem no existe: 404 antes de validar el cuerpo

    UUID manualSinProducto = UUID.randomUUID();
    putJson(shoppingUrl(casa.id(), manualSinProducto), ana, shoppingBody(null, "Agua", "1", "L"))
        .andExpect(status().isOk());
    postJson(
            shoppingUrl(casa.id(), manualSinProducto) + "/buy",
            ana,
            Map.of("itemId", UUID.randomUUID(), "quantity", 1, "location", "PANTRY"))
        .andExpect(status().isBadRequest()); // falta productId/newProduct
    Map<String, Object> bothForExisting = new HashMap<>();
    bothForExisting.put("itemId", UUID.randomUUID());
    bothForExisting.put("quantity", 1);
    bothForExisting.put("location", "PANTRY");
    bothForExisting.put("productId", productId);
    bothForExisting.put(
        "newProduct", Map.of("id", UUID.randomUUID(), "name", "Otra", "defaultUnit", "L"));
    postJson(shoppingUrl(casa.id(), manualSinProducto) + "/buy", ana, bothForExisting)
        .andExpect(status().isBadRequest()); // ambos a la vez
    postJson(
            shoppingUrl(casa.id(), manualSinProducto) + "/buy",
            ana,
            Map.of(
                "itemId",
                UUID.randomUUID(),
                "quantity",
                0,
                "location",
                "PANTRY",
                "productId",
                productId))
        .andExpect(status().isBadRequest());
    postJson(
            shoppingUrl(casa.id(), manualSinProducto) + "/buy",
            ana,
            Map.of(
                "itemId",
                UUID.randomUUID(),
                "quantity",
                1,
                "location",
                "PANTRY",
                "productId",
                productId,
                "newProduct",
                Map.of("id", UUID.randomUUID(), "name", "Otra", "defaultUnit", "L")))
        .andExpect(status().isBadRequest());
    postJson(
            shoppingUrl(casa.id(), manualSinProducto) + "/buy",
            ana,
            Map.of(
                "itemId",
                UUID.randomUUID(),
                "quantity",
                1,
                "location",
                "NEVERA",
                "productId",
                productId))
        .andExpect(status().isBadRequest());

    // Convertirse en MEMBER permite gestionar la lista, incluida la compra.
    addMember(ana, casa.id(), beto);
    assertThat(listShopping(beto, casa.id(), null).get("totalElements").asInt()).isEqualTo(2);
    UUID memberManualId = UUID.randomUUID();
    putJson(
            shoppingUrl(casa.id(), memberManualId),
            beto,
            shoppingBody(betoProduct.id(), "Pan integral", "2", "UNIT"))
        .andExpect(status().isNotFound()); // producto de otro hogar
    UUID memberProductId = UUID.randomUUID();
    Map<String, Object> memberBuy = new HashMap<>();
    memberBuy.put("itemId", UUID.randomUUID());
    memberBuy.put("quantity", 2);
    memberBuy.put("location", "PANTRY");
    memberBuy.put(
        "newProduct",
        Map.of("id", memberProductId, "name", "Agua", "defaultUnit", "L", "isPriority", false));
    MvcResult memberBought =
        postJson(shoppingUrl(casa.id(), manualSinProducto) + "/buy", beto, memberBuy)
            .andExpect(status().isOk())
            .andReturn();
    ShoppingItemResponse boughtByMember = parse(memberBought, ShoppingItemResponse.class);
    assertThat(boughtByMember.status().name()).isEqualTo("BOUGHT");
    assertThat(boughtByMember.boughtBy()).isEqualTo(beto.id());
    assertThat(boughtByMember.productId()).isEqualTo(memberProductId);
    postJson(refreshUrl(casa.id()), beto, Map.of()).andExpect(status().isNoContent());

    UUID memberItemId = UUID.randomUUID();
    putJson(
            shoppingUrl(casa.id(), memberItemId),
            beto,
            shoppingBody(null, "Servilletas", "1", "UNIT"))
        .andExpect(status().isOk());
    mockMvc
        .perform(
            delete(shoppingUrl(casa.id(), memberItemId))
                .header("Authorization", bearer(beto.accessToken())))
        .andExpect(status().isNoContent());
  }

  // ---------------------------------------------------------------------------
  // Sync pull/push de shopping_item, auditoría, duplicados y rechazos
  // ---------------------------------------------------------------------------

  @Test
  void syncPushAndPullShoppingItemsValidatesAuditDuplicatesAndRejections() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");
    UserSession beto = registerUser();
    addMember(ana, casa.id(), beto);

    UUID productId = UUID.randomUUID();
    UUID lotId = UUID.randomUUID();
    UUID movementId = UUID.randomUUID();
    UUID autoId = UUID.randomUUID();

    // Lote de orden de push: producto -> lote -> movimiento -> shopping; el servidor no genera
    // automáticos por su cuenta en sync.
    Map<String, Object> productPayload = priorityProductBody("Leche", "L", "2");
    productPayload.put("createdAt", "2000-01-01T00:00:00Z");
    Map<String, Object> itemPayload = itemBody(productId, "0.5", "L", "FRIDGE");
    itemPayload.put("createdAt", "2000-01-01T00:00:00Z");
    Map<String, Object> movementPayload =
        movementPayload(lotId, "ADD", "0.5", null, "FRIDGE", null);
    movementPayload.put("createdAt", "2000-01-01T00:00:00Z");
    Map<String, Object> autoPayload =
        shoppingPayload(productId, "Leche", "1.5", "L", "AUTO_PRIORITY", "PENDING");
    List<Map<String, Object>> changes =
        orderedChanges(
            change("product", productId, "UPSERT", productPayload),
            change("inventory_item", lotId, "UPSERT", itemPayload),
            change("inventory_movement", movementId, "UPSERT", movementPayload),
            change("shopping_item", autoId, "UPSERT", autoPayload));

    JsonNode pushed = pushChanges(beto, casa.id(), changes);
    assertThat(statuses(pushed)).containsExactly("APPLIED", "APPLIED", "APPLIED", "APPLIED");
    assertThat(
            jdbcTemplate.queryForObject(
                "select count(*) from shopping_items where household_id = ?",
                Integer.class,
                casa.id()))
        .isEqualTo(1);

    // Pull: payload completo con auditoría del servidor (no la del payload inventado).
    JsonNode pulled = pull(ana, casa.id(), null);
    JsonNode autoChange = changeOf(pulled, "shopping_item", autoId);
    assertThat(autoChange).isNotNull();
    assertThat(autoChange.get("operation").asText()).isEqualTo("UPSERT");
    JsonNode autoNode = autoChange.get("payload");
    assertThat(autoNode.get("productId").asText()).isEqualTo(productId.toString());
    assertThat(autoNode.get("name").asText()).isEqualTo("Leche");
    assertThat(autoNode.get("quantity").decimalValue()).isEqualByComparingTo("1.5");
    assertThat(autoNode.get("source").asText()).isEqualTo("AUTO_PRIORITY");
    assertThat(autoNode.get("status").asText()).isEqualTo("PENDING");
    assertThat(autoNode.get("addedBy").asText()).isEqualTo(beto.id().toString());
    assertThat(autoNode.get("boughtBy").isNull()).isTrue();
    assertThat(autoNode.get("boughtAt").isNull()).isTrue();
    assertThat(autoNode.get("createdAt").asText()).doesNotStartWith("2000");
    assertThat(autoNode.get("deletedAt").isNull()).isTrue();
    String cursor = pulled.get("nextCursor").asText();

    // Duplicado pendiente del mismo producto: rechazo con código estable.
    UUID duplicateId = UUID.randomUUID();
    JsonNode duplicate =
        pushChanges(
            ana,
            casa.id(),
            List.of(
                change(
                    "shopping_item",
                    duplicateId,
                    "UPSERT",
                    shoppingPayload(productId, "Leche", "1", "L", "AUTO_PRIORITY", "PENDING"))));
    assertThat(statuses(duplicate)).containsExactly("REJECTED");
    assertThat(duplicate.get("results").get(0).get("reason").asText())
        .isEqualTo("SHOPPING_ITEM_DUPLICATE");
    assertThat(
            jdbcTemplate.queryForObject(
                "select count(*) from shopping_items where id = ?", Integer.class, duplicateId))
        .isZero();

    // Payloads inválidos / producto inexistente / producto de otro hogar.
    UserSession carlos = registerUser();
    HouseholdResponse casaCarlos = createHousehold(carlos, "Casa de Carlos");
    ProductResponse foreignProduct = createProduct(carlos, casaCarlos.id(), "Ajeno");

    List<Map<String, Object>> badChanges = new ArrayList<>();
    badChanges.add(
        change(
            "shopping_item",
            UUID.randomUUID(),
            "UPSERT",
            shoppingPayload(null, "Sin producto", "1", "UNIT", "AUTO_PRIORITY", "PENDING")));
    badChanges.add(
        change(
            "shopping_item",
            UUID.randomUUID(),
            "UPSERT",
            shoppingPayload(productId, "Unidad mala", "1", "UNIT", "MANUAL", "PENDING")));
    badChanges.add(
        change(
            "shopping_item",
            UUID.randomUUID(),
            "UPSERT",
            shoppingPayload(productId, "Cero", "0", "L", "MANUAL", "PENDING")));
    badChanges.add(
        change(
            "shopping_item",
            UUID.randomUUID(),
            "UPSERT",
            shoppingPayload(UUID.randomUUID(), "Fantasma", "1", "L", "MANUAL", "PENDING")));
    badChanges.add(
        change(
            "shopping_item",
            UUID.randomUUID(),
            "UPSERT",
            shoppingPayload(foreignProduct.id(), "Ajeno", "1", "UNIT", "MANUAL", "PENDING")));
    badChanges.add(change("shopping_item", UUID.randomUUID(), "UPSERT", "no-es-objeto"));
    JsonNode rejected = pushChanges(ana, casa.id(), badChanges);
    assertThat(statuses(rejected)).containsOnly("REJECTED");
    assertThat(rejected.get("results").get(0).get("reason").asText()).isEqualTo("INVALID_PAYLOAD");
    assertThat(rejected.get("results").get(1).get("reason").asText()).isEqualTo("INVALID_PAYLOAD");
    assertThat(rejected.get("results").get(2).get("reason").asText()).isEqualTo("INVALID_PAYLOAD");
    assertThat(rejected.get("results").get(3).get("reason").asText()).isEqualTo("NOT_FOUND");
    assertThat(rejected.get("results").get(4).get("reason").asText()).isEqualTo("NOT_FOUND");
    assertThat(rejected.get("results").get(5).get("reason").asText()).isEqualTo("INVALID_PAYLOAD");

    // Manual sin producto: alta y edición por otro miembro conserva addedBy y actualiza updatedBy.
    UUID manualId = UUID.randomUUID();
    JsonNode manualCreated =
        pushChanges(
            beto,
            casa.id(),
            List.of(
                change(
                    "shopping_item",
                    manualId,
                    "UPSERT",
                    shoppingPayload(null, "Servilletas", "2", "UNIT", "MANUAL", "PENDING"))));
    assertThat(statuses(manualCreated)).containsExactly("APPLIED");
    String manualUpdatedAt =
        jdbcTemplate.queryForObject(
            "select updated_at::text from shopping_items where id = ?", String.class, manualId);
    Map<String, Object> editedManual =
        shoppingPayload(null, "Servilletas grandes", "3", "UNIT", "MANUAL", "PENDING");
    JsonNode manualEdited =
        pushChanges(
            ana, casa.id(), List.of(change("shopping_item", manualId, "UPSERT", editedManual)));
    assertThat(statuses(manualEdited)).containsExactly("APPLIED");
    Map<String, Object> manualRow =
        jdbcTemplate.queryForMap(
            "select name, quantity, added_by, updated_by, status from shopping_items where id = ?",
            manualId);
    assertThat(manualRow.get("name")).isEqualTo("Servilletas grandes");
    assertThat((BigDecimal) manualRow.get("quantity")).isEqualByComparingTo("3");
    assertThat(manualRow.get("added_by")).isEqualTo(beto.id());
    assertThat(manualRow.get("updated_by")).isEqualTo(ana.id());
    assertThat(manualRow.get("status")).isEqualTo("PENDING");
    assertThat(manualUpdatedAt).isNotBlank();

    // Transición PENDING -> BOUGHT aceptada (compra offline del cliente); servidor pone auditoría.
    JsonNode bought =
        pushChanges(
            ana,
            casa.id(),
            List.of(
                change(
                    "shopping_item",
                    manualId,
                    "UPSERT",
                    shoppingPayload(
                        null, "Servilletas grandes", "3", "UNIT", "MANUAL", "BOUGHT"))));
    assertThat(statuses(bought)).containsExactly("APPLIED");
    Map<String, Object> boughtRow =
        jdbcTemplate.queryForMap(
            "select status, bought_by, bought_at, name from shopping_items where id = ?", manualId);
    assertThat(boughtRow.get("status")).isEqualTo("BOUGHT");
    assertThat(boughtRow.get("bought_by")).isEqualTo(ana.id());
    assertThat(boughtRow.get("bought_at")).isNotNull();

    // Reintento idéntico de BOUGHT: APPLIED sin cambiar nada.
    String boughtUpdatedAt =
        jdbcTemplate.queryForObject(
            "select updated_at::text from shopping_items where id = ?", String.class, manualId);
    JsonNode retryBought =
        pushChanges(
            ana,
            casa.id(),
            List.of(
                change(
                    "shopping_item",
                    manualId,
                    "UPSERT",
                    shoppingPayload(
                        null, "Servilletas grandes", "3", "UNIT", "MANUAL", "BOUGHT"))));
    assertThat(statuses(retryBought)).containsExactly("APPLIED");
    assertThat(
            jdbcTemplate.queryForObject(
                "select updated_at::text from shopping_items where id = ?", String.class, manualId))
        .isEqualTo(boughtUpdatedAt);

    // Editar o borrar un BOUGHT: rechazo inmutable.
    JsonNode editBought =
        pushChanges(
            ana,
            casa.id(),
            List.of(
                change(
                    "shopping_item",
                    manualId,
                    "UPSERT",
                    shoppingPayload(null, "Otro nombre", "3", "UNIT", "MANUAL", "BOUGHT"))));
    assertThat(statuses(editBought)).containsExactly("REJECTED");
    assertThat(editBought.get("results").get(0).get("reason").asText())
        .isEqualTo("SHOPPING_ITEM_IMMUTABLE");
    JsonNode deleteBought =
        pushChanges(ana, casa.id(), List.of(change("shopping_item", manualId, "DELETE", null)));
    assertThat(statuses(deleteBought)).containsExactly("REJECTED");
    assertThat(deleteBought.get("results").get(0).get("reason").asText())
        .isEqualTo("SHOPPING_ITEM_IMMUTABLE");

    // DELETE de pendiente: APPLIED e idempotente; el pull incremental trae operation DELETE.
    JsonNode deleteAuto =
        pushChanges(ana, casa.id(), List.of(change("shopping_item", autoId, "DELETE", null)));
    assertThat(statuses(deleteAuto)).containsExactly("APPLIED");
    JsonNode deleteAutoAgain =
        pushChanges(ana, casa.id(), List.of(change("shopping_item", autoId, "DELETE", null)));
    assertThat(statuses(deleteAutoAgain)).containsExactly("APPLIED");
    JsonNode afterDelete = pull(ana, casa.id(), cursor);
    JsonNode deletedAuto = changeOf(afterDelete, "shopping_item", autoId);
    assertThat(deletedAuto).isNotNull();
    assertThat(deletedAuto.get("operation").asText()).isEqualTo("DELETE");
    assertThat(deletedAuto.get("payload").get("deletedAt").isNull()).isFalse();
  }

  // ---------------------------------------------------------------------------
  // Producto borrado desde sync: cancela automáticos y deja manuales como snapshot
  // ---------------------------------------------------------------------------

  @Test
  void syncProductDeleteCleansAutomaticItemsAndKeepsManualSnapshots() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");

    UUID autoProduct = UUID.randomUUID();
    putJson(productsUrl(casa.id(), autoProduct), ana, priorityProductBody("Leche", "L", "2"))
        .andExpect(status().isOk());
    UUID autoId =
        UUID.fromString(onlyPending(listShopping(ana, casa.id(), null)).get("id").asText());

    // Producto con manual: se borra su automático y se crea un manual que queda como snapshot.
    UUID manualProduct = UUID.randomUUID();
    putJson(productsUrl(casa.id(), manualProduct), ana, priorityProductBody("Pan", "UNIT", "1"))
        .andExpect(status().isOk());
    JsonNode autoPan = findPendingByProduct(listShopping(ana, casa.id(), null), manualProduct);
    UUID autoPanId = UUID.fromString(autoPan.get("id").asText());
    mockMvc
        .perform(
            delete(shoppingUrl(casa.id(), autoPanId))
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNoContent());
    UUID manualId = UUID.randomUUID();
    putJson(
            shoppingUrl(casa.id(), manualId),
            ana,
            shoppingBody(manualProduct, "Pan del pueblo", "1", "UNIT"))
        .andExpect(status().isOk());

    // Producto prioritario creado por sync: el servidor no genera el automático.
    UUID syncProduct = UUID.randomUUID();
    JsonNode syncCreated =
        pushChanges(
            ana,
            casa.id(),
            List.of(
                change("product", syncProduct, "UPSERT", priorityProductBody("Aceite", "L", "2"))));
    assertThat(statuses(syncCreated)).containsExactly("APPLIED");
    assertThat(
            jdbcTemplate.queryForObject(
                "select count(*) from shopping_items where product_id = ?",
                Integer.class,
                syncProduct))
        .isZero();

    // Borrar producto por sync: cancela solo el automático de ese producto; no regenera otros;
    // el manual del otro producto permanece intacto como snapshot.
    JsonNode deleteAutoProduct =
        pushChanges(ana, casa.id(), List.of(change("product", autoProduct, "DELETE", null)));
    assertThat(statuses(deleteAutoProduct)).containsExactly("APPLIED");
    assertThat(
            jdbcTemplate.queryForObject(
                "select deleted_at is not null from shopping_items where id = ?",
                Boolean.class,
                autoId))
        .isTrue();
    JsonNode deleteManualProduct =
        pushChanges(ana, casa.id(), List.of(change("product", manualProduct, "DELETE", null)));
    assertThat(statuses(deleteManualProduct)).containsExactly("APPLIED");

    Map<String, Object> manualRow =
        jdbcTemplate.queryForMap(
            "select status, product_id, deleted_at, name from shopping_items where id = ?",
            manualId);
    assertThat(manualRow.get("status")).isEqualTo("PENDING");
    assertThat(manualRow.get("product_id")).isEqualTo(manualProduct);
    assertThat(manualRow.get("deleted_at")).isNull();
    assertThat(manualRow.get("name")).isEqualTo("Pan del pueblo");
    assertThat(
            jdbcTemplate.queryForObject(
                "select count(*) from shopping_items where product_id = ?",
                Integer.class,
                syncProduct))
        .isZero();

    JsonNode pulled = pull(ana, casa.id(), null);
    JsonNode autoChange = changeOf(pulled, "shopping_item", autoId);
    assertThat(autoChange.get("operation").asText()).isEqualTo("DELETE");
    assertThat(autoChange.get("payload").get("deletedAt").isNull()).isFalse();
    JsonNode manualChange = changeOf(pulled, "shopping_item", manualId);
    assertThat(manualChange.get("operation").asText()).isEqualTo("UPSERT");
    assertThat(manualChange.get("payload").get("productId").asText())
        .isEqualTo(manualProduct.toString());
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private String shoppingUrl(UUID householdId) {
    return "/api/v1/households/" + householdId + "/shopping-items";
  }

  private String shoppingUrl(UUID householdId, UUID itemId) {
    return shoppingUrl(householdId) + "/" + itemId;
  }

  private String refreshUrl(UUID householdId) {
    return "/api/v1/households/" + householdId + "/shopping/refresh";
  }

  private Map<String, Object> priorityProductBody(String name, String unit, String minQuantity) {
    Map<String, Object> body = productBody(name);
    body.put("defaultUnit", unit);
    body.put("isPriority", true);
    body.put("minQuantity", new BigDecimal(minQuantity));
    return body;
  }

  private Map<String, Object> shoppingBody(
      UUID productId, String name, Object quantity, String unit) {
    Map<String, Object> body = new HashMap<>();
    if (productId != null) {
      body.put("productId", productId);
    }
    body.put("name", name);
    body.put("quantity", new BigDecimal(quantity.toString()));
    body.put("unit", unit);
    return body;
  }

  private Map<String, Object> shoppingPayload(
      UUID productId, String name, Object quantity, String unit, String source, String status) {
    Map<String, Object> payload = shoppingBody(productId, name, quantity, unit);
    payload.put("source", source);
    payload.put("status", status);
    return payload;
  }

  private InventoryItemResponse createIngredientItemWithUnit(
      UserSession session,
      UUID householdId,
      UUID productId,
      Object quantity,
      String unit,
      String location)
      throws Exception {
    UUID itemId = UUID.randomUUID();
    MvcResult result =
        putJson(
                itemsUrl(householdId, itemId),
                session,
                itemBody(productId, quantity, unit, location))
            .andExpect(status().isOk())
            .andReturn();
    return parse(result, InventoryItemResponse.class);
  }

  private Map<String, Object> itemBody(
      UUID productId, Object quantity, String unit, String location) {
    Map<String, Object> body = ingredientBody(productId, quantity, location);
    body.put("unit", unit);
    return body;
  }

  private JsonNode listShopping(UserSession session, UUID householdId, String status)
      throws Exception {
    String url = shoppingUrl(householdId);
    if (status != null) {
      url += "?status=" + status;
    }
    return getTree(url, session);
  }

  private JsonNode onlyPending(JsonNode list) {
    assertThat(list.get("totalElements").asInt()).isEqualTo(1);
    return list.get("content").get(0);
  }

  private JsonNode findPendingByProduct(JsonNode list, UUID productId) {
    for (JsonNode item : list.get("content")) {
      if (productId.toString().equals(item.get("productId").asText())) {
        return item;
      }
    }
    return null;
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

  private JsonNode pull(UserSession session, UUID householdId, String since) throws Exception {
    String url = "/api/v1/households/" + householdId + "/sync/pull";
    if (since != null) {
      url += "?since=" + since;
    }
    return getTree(url, session);
  }

  @SafeVarargs
  private List<Map<String, Object>> orderedChanges(Map<String, Object>... changes) {
    return List.of(changes);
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

  private JsonNode changeOf(JsonNode pull, String entity, UUID id) {
    for (JsonNode change : pull.get("changes")) {
      if (change.get("entity").asText().equals(entity)
          && change.get("id").asText().equals(id.toString())) {
        return change;
      }
    }
    return null;
  }

  private List<String> statuses(JsonNode response) {
    List<String> statuses = new ArrayList<>();
    for (JsonNode result : response.get("results")) {
      statuses.add(result.get("status").asText());
    }
    return statuses;
  }
}
