package io.github.sentyee.despensa.nutrition.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.github.sentyee.despensa.catalog.domain.FoodGroups;
import io.github.sentyee.despensa.common.domain.InvalidNutritionPeriodException;
import io.github.sentyee.despensa.inventory.domain.ItemKind;
import io.github.sentyee.despensa.inventory.domain.MovementType;
import io.github.sentyee.despensa.inventory.domain.Unit;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class NutritionBalanceCalculatorTest {

  private static final UUID HOUSEHOLD = UUID.fromString("11111111-1111-4111-8111-111111111111");
  private static final UUID OTHER_HOUSEHOLD =
      UUID.fromString("22222222-2222-4222-8222-222222222222");
  private static final ZoneId MADRID = ZoneId.of("Europe/Madrid");
  private static final LocalDate WEEK_START = LocalDate.of(2026, 1, 5);
  private static final LocalDate WEEK_END = LocalDate.of(2026, 1, 11);
  private static final NutritionWeek COMPLETED_WEEK =
      new NutritionWeek(WEEK_START, WEEK_END, false, 7);

  @Test
  void calendarResolvesNaturalWeeksWithLeapYearsYearBoundariesAndLookbackLimit() {
    NutritionWeek leapWeek = NutritionCalendar.resolve(LocalDate.of(2028, 2, 29), null);
    assertThat(leapWeek.weekStart()).isEqualTo(LocalDate.of(2028, 2, 28));
    assertThat(leapWeek.weekEnd()).isEqualTo(LocalDate.of(2028, 3, 5));
    assertThat(leapWeek.inProgress()).isTrue();
    assertThat(leapWeek.elapsedDays()).isEqualTo(2);

    NutritionWeek yearBoundary = NutritionCalendar.resolve(LocalDate.of(2027, 1, 1), null);
    assertThat(yearBoundary.weekStart()).isEqualTo(LocalDate.of(2026, 12, 28));
    assertThat(yearBoundary.weekEnd()).isEqualTo(LocalDate.of(2027, 1, 3));
    assertThat(yearBoundary.elapsedDays()).isEqualTo(5);

    NutritionWeek oldestAllowed =
        NutritionCalendar.resolve(LocalDate.of(2026, 4, 2), LocalDate.of(2026, 3, 2));
    assertThat(oldestAllowed.weekStart()).isEqualTo(LocalDate.of(2026, 3, 2));
    assertThat(oldestAllowed.weekEnd()).isEqualTo(LocalDate.of(2026, 3, 8));
    assertThat(oldestAllowed.inProgress()).isFalse();
    assertThat(oldestAllowed.elapsedDays()).isEqualTo(7);

    LocalDate today = LocalDate.of(2026, 4, 2);
    assertThatThrownBy(() -> NutritionCalendar.resolve(today, LocalDate.of(2026, 2, 23)))
        .isInstanceOf(InvalidNutritionPeriodException.class);
    assertThatThrownBy(() -> NutritionCalendar.resolve(today, LocalDate.of(2026, 3, 31)))
        .isInstanceOf(InvalidNutritionPeriodException.class);
    assertThatThrownBy(() -> NutritionCalendar.resolve(today, LocalDate.of(2026, 4, 6)))
        .isInstanceOf(InvalidNutritionPeriodException.class);
  }

  @Test
  void emptyWeekReturnsAllGroupsWithFullTargetsAndNoWarnings() {
    NutritionBalanceResult result =
        calculate(COMPLETED_WEEK, configs(), NutritionLedgerData.empty());

    assertThat(result.weekStart()).isEqualTo(WEEK_START);
    assertThat(result.weekEnd()).isEqualTo(WEEK_END);
    assertThat(result.groups()).hasSize(9);
    assertThat(result.groups())
        .extracting(NutritionBalanceResult.GroupBalance::group)
        .containsExactly(
            "FRUTA",
            "VERDURA",
            "PROTEINA",
            "CEREAL",
            "LEGUMBRE",
            "LACTEO",
            "GRASA",
            "PLATO_PREPARADO",
            "OTROS");
    assertThat(result.groups())
        .allSatisfy(
            group -> {
              assertThat(group.rations()).isEqualByComparingTo("0");
              assertThat(group.status())
                  .isEqualTo(
                      group.targetRations().signum() == 0
                          ? NutritionBalanceStatus.BALANCED
                          : NutritionBalanceStatus.LOW);
            });
    assertThat(result.unclassifiedRations()).isEqualByComparingTo("0");
    assertThat(result.totals().classifiedRations()).isEqualByComparingTo("0");
    assertThat(result.totals().totalRations()).isEqualByComparingTo("0");
    assertThat(result.totals().targetRations()).isEqualByComparingTo("77");
    assertThat(result.warnings()).isEmpty();
  }

  @Test
  void resolvesCatalogFirstThenProductGroupAndFallsBackToUnclassified() {
    UUID catalogFood = UUID.randomUUID();
    UUID catalogProduct = UUID.randomUUID();
    UUID fallbackProduct = UUID.randomUUID();
    UUID unknownProduct = UUID.randomUUID();
    UUID catalogItem = UUID.randomUUID();
    UUID fallbackItem = UUID.randomUUID();
    UUID unknownItem = UUID.randomUUID();

    List<NutritionMovementData> movements =
        List.of(
            consume(HOUSEHOLD, catalogItem, "2", at(0)),
            consume(HOUSEHOLD, fallbackItem, "100", at(1)),
            consume(HOUSEHOLD, unknownItem, "250", at(2)));

    NutritionBalanceResult result =
        calculate(
            COMPLETED_WEEK,
            configs(),
            ledger(
                movements,
                List.of(
                    ledgerItem(
                        catalogItem,
                        HOUSEHOLD,
                        catalogProduct,
                        ItemKind.INGREDIENT,
                        Unit.UNIT,
                        null),
                    ledgerItem(
                        fallbackItem,
                        HOUSEHOLD,
                        fallbackProduct,
                        ItemKind.INGREDIENT,
                        Unit.G,
                        null),
                    ledgerItem(
                        unknownItem, HOUSEHOLD, unknownProduct, ItemKind.INGREDIENT, Unit.G, null)),
                List.of(
                    new NutritionProductData(
                        catalogProduct, HOUSEHOLD, catalogFood, FoodGroups.PROTEINA),
                    new NutritionProductData(
                        fallbackProduct, HOUSEHOLD, UUID.randomUUID(), FoodGroups.PROTEINA),
                    new NutritionProductData(unknownProduct, HOUSEHOLD, null, null)),
                Map.of(catalogFood, FoodGroups.FRUTA)));

    assertThat(group(result, "FRUTA").rations()).isEqualByComparingTo("2");
    assertThat(group(result, "PROTEINA").rations()).isEqualByComparingTo("1");
    assertThat(group(result, "OTROS").rations()).isEqualByComparingTo("0");
    assertThat(result.unclassifiedRations()).isEqualByComparingTo("2.5");
    assertThat(result.totals().classifiedRations()).isEqualByComparingTo("3");
    assertThat(result.totals().totalRations()).isEqualByComparingTo("5.5");
    assertThat(result.warnings())
        .containsExactly(
            new NutritionBalanceResult.Warning(
                NutritionBalanceResult.WarningCode.UNCLASSIFIED_CONSUMPTIONS, 1));
  }

  @Test
  void convertsGramsMillilitersAndUnitsExactlyWithConfiguredServingEquivalences() {
    UUID fruitProduct = UUID.randomUUID();
    List<NutritionMovementData> movements = new ArrayList<>();
    List<NutritionItemData> itemData = new ArrayList<>();
    String[][] cases = {
      {"G", "240"},
      {"KG", "0.24"},
      {"ML", "240"},
      {"L", "0.24"},
      {"UNIT", "2"},
    };
    for (int i = 0; i < cases.length; i++) {
      Unit unit = Unit.valueOf(cases[i][0]);
      UUID itemId = UUID.randomUUID();
      movements.add(consume(HOUSEHOLD, itemId, cases[i][1], at(i)));
      itemData.add(ledgerItem(itemId, HOUSEHOLD, fruitProduct, ItemKind.INGREDIENT, unit, null));
    }

    NutritionBalanceResult result =
        calculate(
            COMPLETED_WEEK,
            configs(),
            ledger(
                movements,
                itemData,
                List.of(new NutritionProductData(fruitProduct, HOUSEHOLD, null, FoodGroups.FRUTA)),
                Map.of()));

    assertThat(group(result, "FRUTA").rations()).isEqualByComparingTo("10");
    assertThat(result.totals().classifiedRations()).isEqualByComparingTo("10");
  }

  @Test
  void roundsRationsToThreeDecimalsHalfUp() {
    UUID cerealProduct = UUID.randomUUID();
    UUID itemId = UUID.randomUUID();
    NutritionBalanceResult result =
        calculate(
            COMPLETED_WEEK,
            configs(),
            ledger(
                List.of(consume(HOUSEHOLD, itemId, "100", at(0))),
                List.of(
                    ledgerItem(
                        itemId, HOUSEHOLD, cerealProduct, ItemKind.INGREDIENT, Unit.G, null)),
                List.of(
                    new NutritionProductData(cerealProduct, HOUSEHOLD, null, FoodGroups.CEREAL)),
                Map.of()));

    assertThat(group(result, "CEREAL").rations()).isEqualByComparingTo("1.667");
    assertThat(group(result, "CEREAL").status()).isEqualTo(NutritionBalanceStatus.LOW);
    assertThat(result.totals().classifiedRations()).isEqualByComparingTo("1.667");
  }

  @Test
  void preparedDishesUsePortionsFromOriginalBatchAndIgnoreDiscardAsConsumption() {
    UUID portionsDish = UUID.randomUUID();
    UUID weightedDish = UUID.randomUUID();
    UUID plainDish = UUID.randomUUID();
    List<NutritionMovementData> movements =
        List.of(
            movement(HOUSEHOLD, portionsDish, MovementType.ADD, "4", at(0)),
            consume(HOUSEHOLD, portionsDish, "1", at(1)),
            consume(HOUSEHOLD, portionsDish, "1", at(2)),
            movement(HOUSEHOLD, portionsDish, MovementType.DISCARD, "-1", at(3)),
            movement(HOUSEHOLD, weightedDish, MovementType.ADD, "900", at(0)),
            consume(HOUSEHOLD, weightedDish, "300", at(1)),
            movement(HOUSEHOLD, plainDish, MovementType.ADD, "2", at(0)),
            consume(HOUSEHOLD, plainDish, "1", at(1)));

    NutritionBalanceResult result =
        calculate(
            COMPLETED_WEEK,
            configs(),
            ledger(
                movements,
                List.of(
                    ledgerItem(portionsDish, HOUSEHOLD, null, ItemKind.PREPARED_DISH, Unit.UNIT, 4),
                    ledgerItem(weightedDish, HOUSEHOLD, null, ItemKind.PREPARED_DISH, Unit.G, 3),
                    ledgerItem(
                        plainDish, HOUSEHOLD, null, ItemKind.PREPARED_DISH, Unit.UNIT, null)),
                List.of(),
                Map.of()));

    // 2 consumos de 1/4 del lote de 4 raciones = 2; 300 g de 900 g con 3 raciones = 1;
    // plato sin portions: 1 UNIT = 1. El descarte no suma. Total 4, por encima del objetivo 3.
    assertThat(group(result, "PLATO_PREPARADO").rations()).isEqualByComparingTo("4");
    assertThat(group(result, "PLATO_PREPARADO").status()).isEqualTo(NutritionBalanceStatus.HIGH);
    assertThat(result.warnings()).isEmpty();
  }

  @Test
  void filtersByHouseholdRangeLocalDateAndOnlyConsumeMovements() {
    UUID appleProduct = UUID.randomUUID();
    UUID appleItem = UUID.randomUUID();
    UUID foreignItem = UUID.randomUUID();
    List<NutritionMovementData> movements =
        List.of(
            // Domingo 23:30 en Madrid antes del lunes: fuera.
            consume(HOUSEHOLD, appleItem, "1", Instant.parse("2026-01-04T22:30:00Z")),
            // Lunes 00:30 en Madrid: dentro.
            consume(HOUSEHOLD, appleItem, "1", Instant.parse("2026-01-04T23:30:00Z")),
            // Domingo 23:59 en Madrid: dentro.
            consume(HOUSEHOLD, appleItem, "1", Instant.parse("2026-01-11T22:59:00Z")),
            // Lunes 00:00 siguiente en Madrid: fuera.
            consume(HOUSEHOLD, appleItem, "1", Instant.parse("2026-01-11T23:00:00Z")),
            movement(
                HOUSEHOLD,
                appleItem,
                MovementType.DISCARD,
                "-2",
                Instant.parse("2026-01-06T12:00:00Z")),
            movement(
                HOUSEHOLD,
                appleItem,
                MovementType.ADJUST,
                "1",
                Instant.parse("2026-01-06T12:00:00Z")),
            movement(
                HOUSEHOLD,
                appleItem,
                MovementType.MOVE,
                null,
                Instant.parse("2026-01-06T12:00:00Z")),
            consume(OTHER_HOUSEHOLD, foreignItem, "5", Instant.parse("2026-01-06T12:00:00Z")));

    NutritionBalanceResult result =
        calculate(
            COMPLETED_WEEK,
            configs(),
            ledger(
                movements,
                List.of(
                    ledgerItem(
                        appleItem, HOUSEHOLD, appleProduct, ItemKind.INGREDIENT, Unit.UNIT, null),
                    ledgerItem(
                        foreignItem,
                        OTHER_HOUSEHOLD,
                        appleProduct,
                        ItemKind.INGREDIENT,
                        Unit.UNIT,
                        null)),
                List.of(new NutritionProductData(appleProduct, HOUSEHOLD, null, FoodGroups.FRUTA)),
                Map.of()));

    assertThat(group(result, "FRUTA").rations()).isEqualByComparingTo("2");
    assertThat(result.unclassifiedRations()).isEqualByComparingTo("0");
    assertThat(result.warnings()).isEmpty();
  }

  @Test
  void inProgressWeekDefersDeficitUntilFridayAndAlwaysUsesFullTargets() {
    UUID fruitProduct = UUID.randomUUID();
    UUID vegetableProduct = UUID.randomUUID();
    UUID proteinProduct = UUID.randomUUID();
    UUID otrosProduct = UUID.randomUUID();
    UUID fruitItem = UUID.randomUUID();
    UUID vegetableItem = UUID.randomUUID();
    UUID proteinItem = UUID.randomUUID();
    UUID otrosItem = UUID.randomUUID();
    List<NutritionMovementData> movements =
        List.of(
            consume(HOUSEHOLD, fruitItem, "1", at(0)),
            consume(HOUSEHOLD, vegetableItem, "21", at(1)),
            consume(HOUSEHOLD, proteinItem, "8", at(2)),
            consume(HOUSEHOLD, otrosItem, "1", at(3)));
    List<NutritionItemData> items =
        List.of(
            ledgerItem(fruitItem, HOUSEHOLD, fruitProduct, ItemKind.INGREDIENT, Unit.UNIT, null),
            ledgerItem(
                vegetableItem, HOUSEHOLD, vegetableProduct, ItemKind.INGREDIENT, Unit.UNIT, null),
            ledgerItem(
                proteinItem, HOUSEHOLD, proteinProduct, ItemKind.INGREDIENT, Unit.UNIT, null),
            ledgerItem(otrosItem, HOUSEHOLD, otrosProduct, ItemKind.INGREDIENT, Unit.UNIT, null));
    List<NutritionProductData> products =
        List.of(
            new NutritionProductData(fruitProduct, HOUSEHOLD, null, FoodGroups.FRUTA),
            new NutritionProductData(vegetableProduct, HOUSEHOLD, null, FoodGroups.VERDURA),
            new NutritionProductData(proteinProduct, HOUSEHOLD, null, FoodGroups.PROTEINA),
            new NutritionProductData(otrosProduct, HOUSEHOLD, null, FoodGroups.OTROS));
    NutritionLedgerData ledger = ledger(movements, items, products, Map.of());

    NutritionWeek thursday = new NutritionWeek(WEEK_START, WEEK_END, true, 4);
    NutritionBalanceResult inProgress = calculate(thursday, configs(), ledger);
    assertThat(inProgress.groups())
        .allSatisfy(
            group -> assertThat(group.status()).isEqualTo(NutritionBalanceStatus.IN_PROGRESS));
    assertThat(group(inProgress, "FRUTA").targetRations()).isEqualByComparingTo("14");
    assertThat(group(inProgress, "OTROS").targetRations()).isEqualByComparingTo("0");

    NutritionWeek friday = new NutritionWeek(WEEK_START, WEEK_END, true, 5);
    NutritionBalanceResult evaluated = calculate(friday, configs(), ledger);
    assertThat(group(evaluated, "FRUTA").status()).isEqualTo(NutritionBalanceStatus.LOW);
    assertThat(group(evaluated, "FRUTA").targetRations()).isEqualByComparingTo("14");
    assertThat(group(evaluated, "VERDURA").status()).isEqualTo(NutritionBalanceStatus.BALANCED);
    assertThat(group(evaluated, "PROTEINA").status()).isEqualTo(NutritionBalanceStatus.HIGH);
    assertThat(group(evaluated, "OTROS").status()).isEqualTo(NutritionBalanceStatus.HIGH);
    assertThat(evaluated.elapsedDays()).isEqualTo(5);
    assertThat(evaluated.inProgress()).isTrue();
  }

  @Test
  void reportsUnconvertibleConsumptionsWithoutInventingUnits() {
    UUID fruitProduct = UUID.randomUUID();
    UUID unclassifiedProduct = UUID.randomUUID();
    UUID unitItem = UUID.randomUUID();
    UUID gramsItem = UUID.randomUUID();
    List<NutritionTargetConfig> gramsOnlyTargets =
        configs().stream()
            .map(
                config ->
                    config.group().equals(FoodGroups.FRUTA)
                            || config.group().equals(FoodGroups.OTROS)
                        ? new NutritionTargetConfig(
                            config.group(),
                            config.weeklyTargetRations(),
                            new NutritionTargetConfig.Serving(config.serving().grams(), null, null))
                        : config)
            .toList();

    List<NutritionMovementData> movements =
        List.of(
            consume(HOUSEHOLD, unitItem, "1", at(0)), consume(HOUSEHOLD, gramsItem, "200", at(1)));
    NutritionBalanceResult result =
        calculate(
            COMPLETED_WEEK,
            gramsOnlyTargets,
            ledger(
                movements,
                List.of(
                    ledgerItem(
                        unitItem, HOUSEHOLD, fruitProduct, ItemKind.INGREDIENT, Unit.UNIT, null),
                    ledgerItem(
                        gramsItem,
                        HOUSEHOLD,
                        unclassifiedProduct,
                        ItemKind.INGREDIENT,
                        Unit.G,
                        null)),
                List.of(
                    new NutritionProductData(fruitProduct, HOUSEHOLD, null, FoodGroups.FRUTA),
                    new NutritionProductData(unclassifiedProduct, HOUSEHOLD, null, null)),
                Map.of()));

    assertThat(group(result, "FRUTA").rations()).isEqualByComparingTo("0");
    assertThat(result.unclassifiedRations()).isEqualByComparingTo("2");
    assertThat(result.warnings())
        .containsExactly(
            new NutritionBalanceResult.Warning(
                NutritionBalanceResult.WarningCode.UNCLASSIFIED_CONSUMPTIONS, 1),
            new NutritionBalanceResult.Warning(
                NutritionBalanceResult.WarningCode.UNCONVERTIBLE_CONSUMPTIONS, 1));
  }

  private static NutritionBalanceResult calculate(
      NutritionWeek week, List<NutritionTargetConfig> targets, NutritionLedgerData ledger) {
    return NutritionBalanceCalculator.calculate(HOUSEHOLD, targets, week, MADRID, ledger);
  }

  private static NutritionLedgerData ledger(
      List<NutritionMovementData> weekMovements,
      List<NutritionItemData> items,
      List<NutritionProductData> products,
      Map<UUID, String> foodGroups) {
    Map<UUID, NutritionItemData> itemsById = new HashMap<>();
    for (NutritionItemData item : items) {
      itemsById.put(item.id(), item);
    }
    Map<UUID, NutritionProductData> productsById = new HashMap<>();
    for (NutritionProductData product : products) {
      productsById.put(product.id(), product);
    }
    return new NutritionLedgerData(
        weekMovements, weekMovements, itemsById, productsById, foodGroups);
  }

  private static NutritionBalanceResult.GroupBalance group(
      NutritionBalanceResult result, String group) {
    return result.groups().stream()
        .filter(candidate -> candidate.group().equals(group))
        .findFirst()
        .orElseThrow();
  }

  private static List<NutritionTargetConfig> configs() {
    return List.of(
        config(FoodGroups.FRUTA, 14, 120, 120, 1),
        config(FoodGroups.VERDURA, 21, 150, 150, 1),
        config(FoodGroups.PROTEINA, 7, 100, 100, 1),
        config(FoodGroups.CEREAL, 14, 60, 60, 1),
        config(FoodGroups.LEGUMBRE, 4, 70, 70, 1),
        config(FoodGroups.LACTEO, 7, 250, 250, 1),
        config(FoodGroups.GRASA, 7, 15, 15, 1),
        config(FoodGroups.PLATO_PREPARADO, 3, 300, 300, 1),
        config(FoodGroups.OTROS, 0, 100, 100, 1));
  }

  private static NutritionTargetConfig config(
      String group, int target, int grams, int milliliters, int units) {
    return new NutritionTargetConfig(
        group,
        BigDecimal.valueOf(target),
        new NutritionTargetConfig.Serving(
            BigDecimal.valueOf(grams), BigDecimal.valueOf(milliliters), BigDecimal.valueOf(units)));
  }

  private static NutritionItemData ledgerItem(
      UUID id, UUID householdId, UUID productId, ItemKind kind, Unit unit, Integer portions) {
    return new NutritionItemData(id, householdId, productId, kind, unit, portions);
  }

  private static NutritionMovementData consume(
      UUID householdId, UUID itemId, String quantity, Instant at) {
    return new NutritionMovementData(
        UUID.randomUUID(),
        householdId,
        itemId,
        MovementType.CONSUME,
        new BigDecimal(quantity).negate(),
        at);
  }

  private static NutritionMovementData movement(
      UUID householdId, UUID itemId, MovementType type, String quantity, Instant at) {
    return new NutritionMovementData(
        UUID.randomUUID(),
        householdId,
        itemId,
        type,
        quantity == null ? null : new BigDecimal(quantity),
        at);
  }

  private static Instant at(int hours) {
    return WEEK_START.atStartOfDay(MADRID).plusHours(hours).toInstant();
  }
}
