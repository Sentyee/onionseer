package io.github.sentyee.despensa.stats.domain;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.sentyee.despensa.inventory.domain.MovementType;
import io.github.sentyee.despensa.inventory.domain.Unit;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class WasteStatsCalculatorTest {

  private static final LocalDate FROM = LocalDate.of(2025, 10, 1);
  private static final LocalDate TO = LocalDate.of(2025, 10, 31);
  private static final UUID PRODUCT_APPLE = id(1);
  private static final UUID PRODUCT_BREAD = id(2);
  private static final UUID PRODUCT_MYSTERY = id(3);
  private static final UUID PRODUCT_CHEESE = id(4);
  private static final UUID ITEM_APPLE = id(101);
  private static final UUID ITEM_BREAD_G = id(102);
  private static final UUID ITEM_MYSTERY_KG = id(103);
  private static final UUID ITEM_BREAD_KG = id(104);
  private static final UUID ITEM_DISH = id(105);
  private static final UUID FOOD_APPLE = id(201);
  private static final UUID FOOD_UNKNOWN = id(202);

  @Test
  void aggregatesQuantitiesGroupsMovementsAndLatestPrices() {
    Map<UUID, WasteItemRecord> items =
        Map.of(
            ITEM_APPLE, new WasteItemRecord(ITEM_APPLE, PRODUCT_APPLE, Unit.UNIT),
            ITEM_BREAD_G, new WasteItemRecord(ITEM_BREAD_G, PRODUCT_BREAD, Unit.G),
            ITEM_MYSTERY_KG, new WasteItemRecord(ITEM_MYSTERY_KG, PRODUCT_MYSTERY, Unit.KG),
            ITEM_BREAD_KG, new WasteItemRecord(ITEM_BREAD_KG, PRODUCT_BREAD, Unit.KG),
            ITEM_DISH, new WasteItemRecord(ITEM_DISH, null, Unit.UNIT));
    Map<UUID, WasteProductRecord> products =
        Map.of(
            PRODUCT_APPLE, new WasteProductRecord(PRODUCT_APPLE, "Manzana", FOOD_APPLE, "OTROS"),
            PRODUCT_BREAD, new WasteProductRecord(PRODUCT_BREAD, "Pan", null, "CEREAL"),
            PRODUCT_MYSTERY, new WasteProductRecord(PRODUCT_MYSTERY, "Misterio", null, null),
            PRODUCT_CHEESE, new WasteProductRecord(PRODUCT_CHEESE, "Queso", null, "LACTEO"));
    WasteInventoryData inventory =
        new WasteInventoryData(
            List.of(
                movement(MovementType.CONSUME, "-2.000", ITEM_APPLE),
                movement(MovementType.DISCARD, "-0.500", ITEM_APPLE),
                movement(MovementType.CONSUME, "-250.000", ITEM_BREAD_G),
                movement(MovementType.DISCARD, "-0.250", ITEM_BREAD_KG),
                movement(MovementType.CONSUME, "-1.000", ITEM_MYSTERY_KG),
                movement(MovementType.DISCARD, "-0.500", ITEM_MYSTERY_KG),
                movement(MovementType.DISCARD, "-1.500", ITEM_DISH),
                movement(MovementType.MOVE, "1.000", ITEM_APPLE),
                new WasteMovementRecord(
                    UUID.randomUUID(), MovementType.CONSUME, new BigDecimal("-1.000"), id(999))),
            items,
            products,
            Map.of(FOOD_APPLE, "FRUTA"));
    List<WastePriceObservation> observations =
        List.of(
            // Empate de fecha: gana el receiptLineId menor (id(21) < id(22)).
            observation(PRODUCT_APPLE, "2025-10-05", id(22), "1.0000", WasteBaseUnit.UNIT),
            observation(PRODUCT_APPLE, "2025-10-05", id(21), "0.9000", WasteBaseUnit.UNIT),
            observation(PRODUCT_APPLE, "2025-10-04", id(20), "0.8000", WasteBaseUnit.UNIT),
            // Gana la fecha mayor; la observación posterior a "to" se ignora.
            observation(PRODUCT_BREAD, "2025-10-10", id(31), "4.5000", WasteBaseUnit.KG),
            observation(PRODUCT_BREAD, "2025-10-11", id(32), "5.0000", WasteBaseUnit.KG),
            observation(PRODUCT_BREAD, "2025-11-01", id(33), "9.9999", WasteBaseUnit.KG));

    WasteStatsResult result = WasteStatsCalculator.calculate(FROM, TO, inventory, observations);

    assertThat(result.from()).isEqualTo(FROM);
    assertThat(result.to()).isEqualTo(TO);
    assertThat(result.consumedMovements()).isEqualTo(3);
    assertThat(result.discardedMovements()).isEqualTo(4);

    assertThat(result.byUnit())
        .extracting(WasteStatsResult.UnitQuantity::unit)
        .containsExactly(Unit.G, Unit.KG, Unit.UNIT);
    assertDecimal(result.byUnit().get(0).consumedQuantity(), "250.000");
    assertThat(result.byUnit().get(0).consumedQuantity().scale()).isEqualTo(3);
    assertDecimal(result.byUnit().get(0).discardedQuantity(), "0.000");
    assertDecimal(result.byUnit().get(1).consumedQuantity(), "1.000");
    assertDecimal(result.byUnit().get(1).discardedQuantity(), "0.750");
    assertDecimal(result.byUnit().get(2).consumedQuantity(), "2.000");
    assertDecimal(result.byUnit().get(2).discardedQuantity(), "2.000");

    WasteStatsResult.EstimatedValue estimated = result.estimatedValue();
    assertDecimal(estimated.consumed(), "3.05");
    assertDecimal(estimated.discarded(), "1.70");
    assertThat(estimated.consumed().scale()).isEqualTo(2);
    assertDecimal(estimated.wasteRate(), "0.3579");
    assertThat(estimated.unpricedConsumedMovements()).isEqualTo(1);
    assertThat(estimated.unpricedDiscardedMovements()).isEqualTo(2);

    assertThat(result.byGroup())
        .extracting(WasteStatsResult.GroupBreakdown::group)
        .containsExactly("FRUTA", "CEREAL", "PLATO_PREPARADO", "SIN_CLASIFICAR");
    WasteStatsResult.GroupBreakdown fruit = result.byGroup().get(0);
    assertThat(fruit.consumedMovements()).isEqualTo(1);
    assertThat(fruit.discardedMovements()).isEqualTo(1);
    assertDecimal(fruit.consumedValue(), "1.80");
    assertDecimal(fruit.discardedValue(), "0.45");
    WasteStatsResult.GroupBreakdown cereal = result.byGroup().get(1);
    assertDecimal(cereal.consumedValue(), "1.25");
    assertDecimal(cereal.discardedValue(), "1.25");
    WasteStatsResult.GroupBreakdown dish = result.byGroup().get(2);
    assertThat(dish.discardedMovements()).isEqualTo(1);
    assertDecimal(dish.discardedValue(), "0.00");
    WasteStatsResult.GroupBreakdown unclassified = result.byGroup().get(3);
    assertThat(unclassified.consumedMovements()).isEqualTo(1);
    assertThat(unclassified.discardedMovements()).isEqualTo(1);
    assertDecimal(unclassified.consumedValue(), "0.00");

    assertThat(result.topDiscarded())
        .extracting(WasteStatsResult.TopDiscarded::name)
        .containsExactly("Pan", "Manzana", null, "Misterio");
    WasteStatsResult.TopDiscarded bread = result.topDiscarded().get(0);
    assertThat(bread.productId()).isEqualTo(PRODUCT_BREAD);
    assertThat(bread.group()).isEqualTo("CEREAL");
    assertThat(bread.unit()).isEqualTo(Unit.KG);
    assertDecimal(bread.discardedQuantity(), "0.250");
    assertDecimal(bread.estimatedValue(), "1.25");
    WasteStatsResult.TopDiscarded apple = result.topDiscarded().get(1);
    assertThat(apple.group()).isEqualTo("FRUTA");
    assertDecimal(apple.estimatedValue(), "0.45");
    WasteStatsResult.TopDiscarded prepared = result.topDiscarded().get(2);
    assertThat(prepared.productId()).isNull();
    assertThat(prepared.group()).isEqualTo("PLATO_PREPARADO");
    assertThat(prepared.estimatedValue()).isNull();
    assertDecimal(prepared.discardedQuantity(), "1.500");
    WasteStatsResult.TopDiscarded mystery = result.topDiscarded().get(3);
    assertThat(mystery.group()).isEqualTo("SIN_CLASIFICAR");
    assertThat(mystery.estimatedValue()).isNull();
  }

  @Test
  void roundsEachMovementHalfUpAndHandlesEmptyPeriodAndCatalogFallback() {
    UUID product = id(11);
    UUID item = id(111);
    WasteInventoryData inventory =
        new WasteInventoryData(
            List.of(
                new WasteMovementRecord(
                    UUID.randomUUID(), MovementType.CONSUME, new BigDecimal("-0.005"), item),
                new WasteMovementRecord(
                    UUID.randomUUID(), MovementType.CONSUME, new BigDecimal("-0.005"), item),
                new WasteMovementRecord(
                    UUID.randomUUID(), MovementType.DISCARD, new BigDecimal("-0.010"), item)),
            Map.of(item, new WasteItemRecord(item, product, Unit.UNIT)),
            Map.of(product, new WasteProductRecord(product, "Chicle", null, "OTROS")),
            Map.of());
    List<WastePriceObservation> observations =
        List.of(observation(product, "2025-10-01", id(41), "0.5000", WasteBaseUnit.UNIT));

    WasteStatsResult result = WasteStatsCalculator.calculate(FROM, TO, inventory, observations);

    // Cada movimiento se redondea por separado (0.0025 -> 0.00), no se suma y redondea al final.
    assertDecimal(result.estimatedValue().consumed(), "0.00");
    assertDecimal(result.estimatedValue().discarded(), "0.01");
    assertDecimal(result.estimatedValue().wasteRate(), "1.0000");
    assertThat(result.byGroup().get(0).group()).isEqualTo("OTROS");

    WasteStatsResult empty =
        WasteStatsCalculator.calculate(FROM, TO, WasteInventoryData.empty(), null);
    assertThat(empty.consumedMovements()).isZero();
    assertThat(empty.discardedMovements()).isZero();
    assertThat(empty.byUnit()).isEmpty();
    assertThat(empty.byGroup()).isEmpty();
    assertThat(empty.topDiscarded()).isEmpty();
    assertDecimal(empty.estimatedValue().consumed(), "0.00");
    assertDecimal(empty.estimatedValue().discarded(), "0.00");
    assertThat(empty.estimatedValue().wasteRate()).isNull();
    assertThat(empty.estimatedValue().unpricedConsumedMovements()).isZero();
    assertThat(empty.estimatedValue().unpricedDiscardedMovements()).isZero();

    // Catálogo con grupo desconocido cae al grupo del producto; sin grupo válido, SIN_CLASIFICAR.
    UUID fallbackProduct = id(12);
    UUID fallbackItem = id(112);
    WasteInventoryData fallback =
        new WasteInventoryData(
            List.of(
                new WasteMovementRecord(
                    UUID.randomUUID(), MovementType.CONSUME, new BigDecimal("-1"), fallbackItem)),
            Map.of(fallbackItem, new WasteItemRecord(fallbackItem, fallbackProduct, Unit.UNIT)),
            Map.of(
                fallbackProduct,
                new WasteProductRecord(fallbackProduct, "Queso", FOOD_UNKNOWN, "LACTEO")),
            Map.of(FOOD_UNKNOWN, "DESCONOCIDO"));
    WasteStatsResult fallbackResult = WasteStatsCalculator.calculate(FROM, TO, fallback, List.of());
    assertThat(fallbackResult.byGroup().get(0).group()).isEqualTo("LACTEO");
    assertThat(fallbackResult.estimatedValue().unpricedConsumedMovements()).isEqualTo(1);
    assertThat(fallbackResult.estimatedValue().wasteRate()).isNull();
  }

  @Test
  void ignoresIncompatibleBaseUnitsAndUnresolvedProducts() {
    UUID liquidProduct = id(21);
    UUID unclassifiedProduct = id(22);
    UUID itemLiters = id(121);
    UUID itemMissingProduct = id(122);
    UUID itemUnknownProduct = id(123);
    WasteInventoryData inventory =
        new WasteInventoryData(
            List.of(
                new WasteMovementRecord(
                    UUID.randomUUID(), MovementType.CONSUME, new BigDecimal("-0.5"), itemLiters),
                new WasteMovementRecord(
                    UUID.randomUUID(),
                    MovementType.DISCARD,
                    new BigDecimal("-1"),
                    itemMissingProduct),
                new WasteMovementRecord(
                    UUID.randomUUID(),
                    MovementType.DISCARD,
                    new BigDecimal("-2"),
                    itemUnknownProduct)),
            Map.of(
                itemLiters, new WasteItemRecord(itemLiters, liquidProduct, Unit.L),
                itemMissingProduct, new WasteItemRecord(itemMissingProduct, id(999), Unit.UNIT),
                itemUnknownProduct,
                    new WasteItemRecord(itemUnknownProduct, unclassifiedProduct, Unit.UNIT)),
            Map.of(
                liquidProduct, new WasteProductRecord(liquidProduct, "Zumo", null, "LACTEO"),
                unclassifiedProduct,
                    new WasteProductRecord(unclassifiedProduct, "Raro", null, null)),
            Map.of());
    // La observación es KG: no sirve para un lote en L.
    List<WastePriceObservation> observations =
        List.of(observation(liquidProduct, "2025-10-02", id(51), "3.0000", WasteBaseUnit.KG));

    WasteStatsResult result = WasteStatsCalculator.calculate(FROM, TO, inventory, observations);

    assertThat(result.consumedMovements()).isEqualTo(1);
    assertThat(result.discardedMovements()).isEqualTo(2);
    assertThat(result.estimatedValue().unpricedConsumedMovements()).isEqualTo(1);
    assertThat(result.estimatedValue().unpricedDiscardedMovements()).isEqualTo(2);
    assertThat(result.estimatedValue().wasteRate()).isNull();
    assertThat(result.byGroup())
        .extracting(WasteStatsResult.GroupBreakdown::group)
        .containsExactly("LACTEO", "SIN_CLASIFICAR");
    assertThat(result.topDiscarded())
        .extracting(WasteStatsResult.TopDiscarded::productId)
        .containsExactly(unclassifiedProduct, null);
  }

  @Test
  void ordersTopDiscardedByValueThenQuantityWithTieBreakersAndLimitsToFive() {
    UUID zeta = id(31);
    UUID alfaCereal = id(32);
    UUID beta = id(33);
    UUID alfaFruit = id(34);
    UUID gamma = id(35);

    Map<UUID, WasteProductRecord> products =
        Map.of(
            zeta, new WasteProductRecord(zeta, "Zeta", null, "FRUTA"),
            alfaCereal, new WasteProductRecord(alfaCereal, "Alfa", null, "CEREAL"),
            beta, new WasteProductRecord(beta, "Beta", null, "FRUTA"),
            alfaFruit, new WasteProductRecord(alfaFruit, "Alfa", null, "FRUTA"),
            gamma, new WasteProductRecord(gamma, "Gamma", null, null));
    Map<UUID, WasteItemRecord> items = new java.util.HashMap<>();
    items.put(id(301), new WasteItemRecord(id(301), zeta, Unit.UNIT));
    items.put(id(302), new WasteItemRecord(id(302), alfaCereal, Unit.UNIT));
    items.put(id(303), new WasteItemRecord(id(303), beta, Unit.UNIT));
    items.put(id(304), new WasteItemRecord(id(304), alfaFruit, Unit.UNIT));
    items.put(id(305), new WasteItemRecord(id(305), gamma, Unit.UNIT));
    items.put(id(306), new WasteItemRecord(id(306), null, Unit.UNIT));

    WasteInventoryData inventory =
        new WasteInventoryData(
            List.of(
                discard("-1.000", id(301)),
                discard("-0.500", id(302)),
                discard("-3.000", id(303)),
                discard("-3.000", id(304)),
                discard("-4.000", id(305)),
                discard("-3.500", id(306))),
            items,
            products,
            Map.of());
    List<WastePriceObservation> observations =
        List.of(
            observation(zeta, "2025-10-01", id(61), "2.0000", WasteBaseUnit.UNIT),
            observation(alfaCereal, "2025-10-01", id(62), "4.0000", WasteBaseUnit.UNIT));

    WasteStatsResult result = WasteStatsCalculator.calculate(FROM, TO, inventory, observations);

    // 2 con valor (empate a 2.00: gana el grupo FRUTA) y 3 sin valor por cantidad descendente.
    // Sin valor: Gamma (4), plato preparado (3,5), Alfa de FRUTA (3; gana por nombre a Beta, 3).
    assertThat(result.topDiscarded())
        .extracting(WasteStatsResult.TopDiscarded::name)
        .containsExactly("Zeta", "Alfa", "Gamma", null, "Alfa");
    assertThat(result.topDiscarded().get(1).group()).isEqualTo("CEREAL");
    assertThat(result.topDiscarded().get(2).group()).isEqualTo("SIN_CLASIFICAR");
    assertThat(result.topDiscarded().get(3).group()).isEqualTo("PLATO_PREPARADO");
    assertThat(result.topDiscarded().get(3).productId()).isNull();
    assertThat(result.topDiscarded().get(3).estimatedValue()).isNull();
    assertThat(result.topDiscarded().get(3).discardedQuantity()).isEqualByComparingTo("3.500");
    assertThat(result.topDiscarded().get(4).group()).isEqualTo("FRUTA");
    assertThat(result.topDiscarded().get(4).productId()).isEqualTo(alfaFruit);
    assertThat(result.topDiscarded().get(4).discardedQuantity()).isEqualByComparingTo("3.000");
  }

  private static UUID id(long value) {
    return new UUID(0L, value);
  }

  private static WasteMovementRecord movement(
      MovementType type, String quantityDelta, UUID itemId) {
    return new WasteMovementRecord(UUID.randomUUID(), type, new BigDecimal(quantityDelta), itemId);
  }

  private static WasteMovementRecord discard(String quantityDelta, UUID itemId) {
    return movement(MovementType.DISCARD, quantityDelta, itemId);
  }

  private static WastePriceObservation observation(
      UUID productId,
      String observedOn,
      UUID receiptLineId,
      String normalizedPrice,
      WasteBaseUnit baseUnit) {
    return new WastePriceObservation(
        productId,
        LocalDate.parse(observedOn),
        receiptLineId,
        new BigDecimal(normalizedPrice),
        baseUnit);
  }

  private static void assertDecimal(BigDecimal actual, String expected) {
    assertThat(actual).isEqualByComparingTo(expected);
  }
}
