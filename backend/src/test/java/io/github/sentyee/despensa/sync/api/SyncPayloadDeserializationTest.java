package io.github.sentyee.despensa.sync.api;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.sentyee.despensa.inventory.api.UpsertItemRequest;
import io.github.sentyee.despensa.inventory.api.UpsertProductRequest;
import io.github.sentyee.despensa.shopping.api.ShoppingItemPayload;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/** La app envía los decimales como strings exactos; Jackson debe aceptarlos como BigDecimal. */
class SyncPayloadDeserializationTest {

  private final ObjectMapper objectMapper = JsonMapper.builder().findAndAddModules().build();

  @Test
  void acceptsDecimalStringsInSyncPayloads() throws Exception {
    SyncMovementPayload movement =
        objectMapper.readValue(
            """
            {"itemId":"11111111-1111-4111-8111-111111111111","type":"ADJUST","quantityDelta":"-0.25"}
            """,
            SyncMovementPayload.class);
    assertThat(movement.quantityDelta()).isEqualByComparingTo("-0.25");

    UpsertProductRequest product =
        objectMapper.readValue(
            """
            {"name":"Leche","defaultUnit":"L","isPriority":true,"minQuantity":"1.5"}
            """,
            UpsertProductRequest.class);
    assertThat(product.minQuantity()).isEqualByComparingTo("1.5");

    UpsertItemRequest item =
        objectMapper.readValue(
            """
            {"productId":"11111111-1111-4111-8111-111111111111","kind":"INGREDIENT",\
            "quantity":"2.5","unit":"L","location":"FRIDGE","state":"OPENED",\
            "openedAt":"2026-05-01T08:00:00Z"}
            """,
            UpsertItemRequest.class);
    assertThat(item.quantity()).isEqualByComparingTo("2.5");
    assertThat(item.openedAt()).isEqualTo(java.time.Instant.parse("2026-05-01T08:00:00Z"));

    ShoppingItemPayload shopping =
        objectMapper.readValue(
            """
            {"productId":"11111111-1111-4111-8111-111111111111","name":"Leche",\
            "quantity":"1.5","unit":"L","source":"AUTO_PRIORITY","status":"PENDING"}
            """,
            ShoppingItemPayload.class);
    assertThat(shopping.quantity()).isEqualByComparingTo("1.5");
    assertThat(shopping.source().name()).isEqualTo("AUTO_PRIORITY");
    assertThat(shopping.status().name()).isEqualTo("PENDING");
  }
}
