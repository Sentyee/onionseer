package io.github.sentyee.despensa.inventory.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import io.github.sentyee.despensa.households.api.HouseholdResponse;
import io.github.sentyee.despensa.inventory.domain.ExpirySource;
import io.github.sentyee.despensa.inventory.domain.ItemState;
import io.github.sentyee.despensa.inventory.domain.Location;
import io.github.sentyee.despensa.support.InventoryTestSupport;
import java.time.LocalDate;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MvcResult;

class InventoryActionIntegrationTest extends InventoryTestSupport {

  @Test
  void moveOpenAndThawFollowTransitionsAndRecordMovements() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");
    ProductResponse product = createProduct(ana, casa.id(), "Leche");
    InventoryItemResponse item = createIngredientItem(ana, casa.id(), product.id(), "1", "PANTRY");
    UUID itemId = item.id();

    // Mover a la nevera aplica la caducidad que manda el cliente, sin recalcularla.
    MvcResult movedResult =
        postJson(
                itemsUrl(casa.id(), itemId) + "/move",
                ana,
                Map.of(
                    "toLocation", "FRIDGE",
                    "expiresOn", "2026-02-01",
                    "expirySource", "RULE"))
            .andExpect(status().isOk())
            .andReturn();
    InventoryItemResponse moved = parse(movedResult, InventoryItemResponse.class);
    assertThat(moved.location()).isEqualTo(Location.FRIDGE);
    assertThat(moved.expiresOn()).isEqualTo(LocalDate.parse("2026-02-01"));
    assertThat(moved.expirySource()).isEqualTo(ExpirySource.RULE);
    assertThat(moved.locationSince()).isAfterOrEqualTo(item.locationSince());

    // Mover a la ubicación en la que ya está es un conflicto de estado.
    postJson(itemsUrl(casa.id(), itemId) + "/move", ana, Map.of("toLocation", "FRIDGE"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.detail").isNotEmpty());
    // expiresOn sin expirySource es inválido.
    postJson(
            itemsUrl(casa.id(), itemId) + "/move",
            ana,
            Map.of("toLocation", "PANTRY", "expiresOn", "2026-03-01"))
        .andExpect(status().isBadRequest());

    // Abrir actualiza estado y caducidad (USER) y deja movimiento OPEN.
    MvcResult openedResult =
        postJson(
                itemsUrl(casa.id(), itemId) + "/open",
                ana,
                Map.of("expiresOn", "2026-01-20", "expirySource", "USER"))
            .andExpect(status().isOk())
            .andReturn();
    InventoryItemResponse opened = parse(openedResult, InventoryItemResponse.class);
    assertThat(opened.state()).isEqualTo(ItemState.OPENED);
    assertThat(opened.expiresOn()).isEqualTo(LocalDate.parse("2026-01-20"));
    assertThat(opened.expirySource()).isEqualTo(ExpirySource.USER);
    assertThat(opened.openedAt()).isNotNull();
    assertThat(opened.thawedAt()).isNull();
    postJson(itemsUrl(casa.id(), itemId) + "/open", ana, Map.of()).andExpect(status().isConflict());

    // No se descongela algo que está en la nevera.
    postNoBody(itemsUrl(casa.id(), itemId) + "/thaw", ana).andExpect(status().isConflict());

    // Al congelador y después descongelar sin cuerpo (la caducidad no cambia).
    postJson(itemsUrl(casa.id(), itemId) + "/move", ana, Map.of("toLocation", "FREEZER"))
        .andExpect(status().isOk());
    MvcResult thawedResult =
        postNoBody(itemsUrl(casa.id(), itemId) + "/thaw", ana)
            .andExpect(status().isOk())
            .andReturn();
    InventoryItemResponse thawed = parse(thawedResult, InventoryItemResponse.class);
    assertThat(thawed.state()).isEqualTo(ItemState.THAWED);
    assertThat(thawed.location()).isEqualTo(Location.FREEZER);
    assertThat(thawed.expiresOn()).isEqualTo(LocalDate.parse("2026-01-20"));
    assertThat(thawed.openedAt()).isEqualTo(opened.openedAt());
    assertThat(thawed.thawedAt()).isNotNull();
    postNoBody(itemsUrl(casa.id(), itemId) + "/thaw", ana).andExpect(status().isConflict());

    JsonNode movements = getTree(itemsUrl(casa.id(), itemId) + "/movements", ana);
    // 4 acciones correctas + el ADD inicial; las acciones rechazadas no dejan movimiento.
    assertThat(movements.get("totalElements").asInt()).isEqualTo(5);
    assertThat(movements.get("content").get(0).get("type").asText()).isEqualTo("THAW");
    assertThat(movements.get("content").get(0).get("quantityDelta").isNull()).isTrue();
    JsonNode lastMove = movements.get("content").get(1);
    assertThat(lastMove.get("type").asText()).isEqualTo("MOVE");
    assertThat(lastMove.get("fromLocation").asText()).isEqualTo("FRIDGE");
    assertThat(lastMove.get("toLocation").asText()).isEqualTo("FREEZER");
    assertThat(movements.get("content").get(2).get("type").asText()).isEqualTo("OPEN");
    JsonNode firstMove = movements.get("content").get(3);
    assertThat(firstMove.get("type").asText()).isEqualTo("MOVE");
    assertThat(firstMove.get("fromLocation").asText()).isEqualTo("PANTRY");
    assertThat(firstMove.get("toLocation").asText()).isEqualTo("FRIDGE");
    assertThat(movements.get("content").get(4).get("type").asText()).isEqualTo("ADD");
  }

  @Test
  void consumeAndDiscardReduceOrSoftDeleteAtZero() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");
    ProductResponse product = createProduct(ana, casa.id(), "Arroz");
    InventoryItemResponse item = createIngredientItem(ana, casa.id(), product.id(), "3", "PANTRY");
    UUID itemId = item.id();

    MvcResult consumedResult =
        postJson(itemsUrl(casa.id(), itemId) + "/consume", ana, Map.of("quantity", 1))
            .andExpect(status().isOk())
            .andReturn();
    InventoryItemResponse consumed = parse(consumedResult, InventoryItemResponse.class);
    assertThat(consumed.quantity()).isEqualByComparingTo("2");
    assertThat(consumed.deletedAt()).isNull();

    // No se puede consumir más de lo que queda: 409 y nada cambia.
    postJson(itemsUrl(casa.id(), itemId) + "/consume", ana, Map.of("quantity", 5))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.detail").isNotEmpty());
    postJson(itemsUrl(casa.id(), itemId) + "/consume", ana, Map.of("quantity", 0))
        .andExpect(status().isBadRequest());
    assertThat(
            getTree(itemsUrl(casa.id()), ana).get("content").get(0).get("quantity").decimalValue())
        .isEqualByComparingTo("2");

    // Descartar exige motivo no vacío.
    postJson(itemsUrl(casa.id(), itemId) + "/discard", ana, Map.of("quantity", 0.5))
        .andExpect(status().isBadRequest());
    postJson(
            itemsUrl(casa.id(), itemId) + "/discard", ana, Map.of("quantity", 0.5, "reason", "   "))
        .andExpect(status().isBadRequest());

    MvcResult discardedResult =
        postJson(
                itemsUrl(casa.id(), itemId) + "/discard",
                ana,
                Map.of("quantity", 0.5, "reason", "  Caducado  "))
            .andExpect(status().isOk())
            .andReturn();
    InventoryItemResponse discarded = parse(discardedResult, InventoryItemResponse.class);
    assertThat(discarded.quantity()).isEqualByComparingTo("1.5");

    // Tirar el resto borra lógicamente el lote (cantidad 0, fuera del listado).
    MvcResult emptiedResult =
        postJson(
                itemsUrl(casa.id(), itemId) + "/discard",
                ana,
                Map.of("quantity", 1.5, "reason", "Se estropeó"))
            .andExpect(status().isOk())
            .andReturn();
    InventoryItemResponse emptied = parse(emptiedResult, InventoryItemResponse.class);
    assertThat(emptied.quantity()).isEqualByComparingTo("0");
    assertThat(emptied.deletedAt()).isNotNull();
    assertThat(getTree(itemsUrl(casa.id()), ana).get("totalElements").asInt()).isZero();

    // Un lote borrado ya no admite acciones, pero su historial sigue consultable.
    postJson(itemsUrl(casa.id(), itemId) + "/consume", ana, Map.of("quantity", 1))
        .andExpect(status().isNotFound());
    postJson(itemsUrl(casa.id(), itemId) + "/open", ana, Map.of()).andExpect(status().isNotFound());

    JsonNode movements = getTree(itemsUrl(casa.id(), itemId) + "/movements", ana);
    assertThat(movements.get("totalElements").asInt()).isEqualTo(4);
    JsonNode discardedLast = movements.get("content").get(0);
    assertThat(discardedLast.get("type").asText()).isEqualTo("DISCARD");
    assertThat(discardedLast.get("quantityDelta").decimalValue()).isEqualByComparingTo("-1.5");
    assertThat(discardedLast.get("reason").asText()).isEqualTo("Se estropeó");
    JsonNode discardedFirst = movements.get("content").get(1);
    assertThat(discardedFirst.get("type").asText()).isEqualTo("DISCARD");
    assertThat(discardedFirst.get("quantityDelta").decimalValue()).isEqualByComparingTo("-0.5");
    assertThat(discardedFirst.get("reason").asText()).isEqualTo("Caducado");
    JsonNode consumedMovement = movements.get("content").get(2);
    assertThat(consumedMovement.get("type").asText()).isEqualTo("CONSUME");
    assertThat(consumedMovement.get("quantityDelta").decimalValue()).isEqualByComparingTo("-1");
    assertThat(movements.get("content").get(3).get("type").asText()).isEqualTo("ADD");

    // Sin lotes activos, el producto ya se puede borrar.
    mockMvc
        .perform(
            delete(productsUrl(casa.id(), product.id()))
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNoContent());
  }

  @Test
  void deletingAccountKeepsHouseholdInventoryAndNullsActor() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");
    UserSession beto = registerUser();
    addMember(ana, casa.id(), beto);

    ProductResponse product = createProduct(beto, casa.id(), "Leche");
    InventoryItemResponse item = createIngredientItem(beto, casa.id(), product.id(), "1", "FRIDGE");

    mockMvc
        .perform(delete("/api/v1/users/me").header("Authorization", bearer(beto.accessToken())))
        .andExpect(status().isNoContent());

    assertThat(getTree(productsUrl(casa.id()), ana).get("totalElements").asInt()).isEqualTo(1);
    assertThat(getTree(itemsUrl(casa.id()), ana).get("totalElements").asInt()).isEqualTo(1);
    JsonNode movements = getTree(itemsUrl(casa.id(), item.id()) + "/movements", ana);
    assertThat(movements.get("totalElements").asInt()).isEqualTo(1);
    assertThat(movements.get("content").get(0).get("userId").isNull()).isTrue();
    assertThat(
            jdbcTemplate.queryForObject(
                "select updated_by is null from products where id = ?",
                Boolean.class,
                product.id()))
        .isTrue();
    assertThat(
            jdbcTemplate.queryForObject(
                "select user_id is null from inventory_movements where item_id = ?",
                Boolean.class,
                item.id()))
        .isTrue();
  }

  @Test
  void deletingHouseholdCascadesInventory() throws Exception {
    UserSession ana = registerUser();
    HouseholdResponse casa = createHousehold(ana, "Casa de Ana");
    ProductResponse product = createProduct(ana, casa.id(), "Leche");
    InventoryItemResponse item = createIngredientItem(ana, casa.id(), product.id(), "1", "FRIDGE");

    mockMvc
        .perform(
            delete("/api/v1/households/{hid}", casa.id())
                .header("Authorization", bearer(ana.accessToken())))
        .andExpect(status().isNoContent());

    assertThat(
            jdbcTemplate.queryForObject(
                "select count(*) from products where household_id = ?", Integer.class, casa.id()))
        .isZero();
    assertThat(
            jdbcTemplate.queryForObject(
                "select count(*) from inventory_items where household_id = ?",
                Integer.class,
                casa.id()))
        .isZero();
    assertThat(
            jdbcTemplate.queryForObject(
                "select count(*) from inventory_movements where household_id = ?",
                Integer.class,
                casa.id()))
        .isZero();
    assertThat(item.id()).isNotNull();
  }
}
