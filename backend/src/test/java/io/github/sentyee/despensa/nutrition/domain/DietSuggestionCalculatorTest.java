package io.github.sentyee.despensa.nutrition.domain;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.sentyee.despensa.catalog.domain.FoodGroups;
import io.github.sentyee.despensa.inventory.domain.ItemKind;
import io.github.sentyee.despensa.inventory.domain.Unit;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class DietSuggestionCalculatorTest {

  private static final UUID HOUSEHOLD = UUID.fromString("11111111-1111-4111-8111-111111111111");
  private static final UUID OTHER_HOUSEHOLD =
      UUID.fromString("22222222-2222-4222-8222-222222222222");

  @Test
  void proposesDeficitAndNoStockSuggestionsFromConfiguredServingsWithoutInventingData() {
    List<NutritionTargetConfig> targets =
        List.of(
            target("FRUTA", "14", "120", "120", "1"),
            target("VERDURA", "21", "150", "150", "1"),
            target("LACTEO", "7", "250", "250", "1"),
            target("LEGUMBRE", "4", "70", "70", "1"),
            target("OTROS", "0", "100", "100", "1"));

    NutritionBalanceResult balance =
        balance(
            group("FRUTA", "2", "14", NutritionBalanceStatus.LOW),
            group("VERDURA", "21", "21", NutritionBalanceStatus.BALANCED),
            group("LACTEO", "7", "7", NutritionBalanceStatus.IN_PROGRESS),
            group("LEGUMBRE", "0", "4", NutritionBalanceStatus.IN_PROGRESS),
            group("OTROS", "0", "0", NutritionBalanceStatus.BALANCED));

    UUID fruitProduct = UUID.randomUUID();
    UUID verduraProduct = UUID.randomUUID();
    NutritionStockData stock =
        new NutritionStockData(
            List.of(
                item(UUID.randomUUID(), HOUSEHOLD, fruitProduct, ItemKind.INGREDIENT),
                item(UUID.randomUUID(), OTHER_HOUSEHOLD, fruitProduct, ItemKind.INGREDIENT)),
            Map.of(
                fruitProduct,
                new NutritionProductData(fruitProduct, HOUSEHOLD, null, FoodGroups.FRUTA),
                verduraProduct,
                new NutritionProductData(verduraProduct, HOUSEHOLD, null, FoodGroups.VERDURA)),
            Map.of());

    List<DietSuggestionCatalogFood> foods =
        List.of(
            food("Zanahoria", "Carrot", FoodGroups.VERDURA, Unit.KG),
            food("Plátano", "Banana", FoodGroups.FRUTA, Unit.UNIT),
            food("Manzana", "Apple", FoodGroups.FRUTA, Unit.UNIT),
            food("Leche", "Milk", FoodGroups.LACTEO, Unit.L),
            food("Lenteja", "Lentil", FoodGroups.LEGUMBRE, Unit.G),
            food("Azúcar", "Sugar", FoodGroups.OTROS, Unit.G));

    List<DietSuggestion> suggestions =
        DietSuggestionCalculator.calculate(HOUSEHOLD, targets, balance, stock, foods);

    assertThat(suggestions)
        .extracting(DietSuggestion::group, DietSuggestion::reason)
        .containsExactly(
            org.assertj.core.groups.Tuple.tuple("FRUTA", DietSuggestionReason.LOW),
            org.assertj.core.groups.Tuple.tuple("VERDURA", DietSuggestionReason.NO_STOCK),
            org.assertj.core.groups.Tuple.tuple("LACTEO", DietSuggestionReason.NO_STOCK),
            org.assertj.core.groups.Tuple.tuple("LEGUMBRE", DietSuggestionReason.NO_STOCK));

    DietSuggestion fruta = suggestions.get(0);
    assertThat(fruta.nameEs()).isEqualTo("Manzana");
    assertThat(fruta.nameEn()).isEqualTo("Apple");
    assertThat(fruta.unit()).isEqualTo(Unit.UNIT);
    assertThat(fruta.quantity()).isEqualByComparingTo("12");

    DietSuggestion verdura = suggestions.get(1);
    assertThat(verdura.nameEs()).isEqualTo("Zanahoria");
    assertThat(verdura.unit()).isEqualTo(Unit.KG);
    assertThat(verdura.quantity()).isEqualByComparingTo("0.15");

    DietSuggestion lacteo = suggestions.get(2);
    assertThat(lacteo.nameEs()).isEqualTo("Leche");
    assertThat(lacteo.unit()).isEqualTo(Unit.L);
    assertThat(lacteo.quantity()).isEqualByComparingTo("0.25");

    DietSuggestion legumbre = suggestions.get(3);
    assertThat(legumbre.quantity()).isEqualByComparingTo("70");
  }

  @Test
  void skipsGroupsWithoutCandidatesWithServingAndReturnsEmptyWhenBalancedAndStocked() {
    List<NutritionTargetConfig> targets =
        List.of(
            target("FRUTA", "14", null, "120", null),
            target("VERDURA", "21", null, null, null),
            target("OTROS", "0", "100", "100", "1"));

    NutritionBalanceResult balanced =
        balance(
            group("FRUTA", "14", "14", NutritionBalanceStatus.BALANCED),
            group("VERDURA", "21", "21", NutritionBalanceStatus.BALANCED),
            group("OTROS", "0", "0", NutritionBalanceStatus.BALANCED));
    UUID fruitProduct = UUID.randomUUID();
    NutritionStockData stocked =
        new NutritionStockData(
            List.of(
                item(UUID.randomUUID(), HOUSEHOLD, fruitProduct, ItemKind.INGREDIENT),
                item(UUID.randomUUID(), HOUSEHOLD, UUID.randomUUID(), ItemKind.PREPARED_DISH)),
            Map.of(
                fruitProduct,
                new NutritionProductData(fruitProduct, HOUSEHOLD, null, FoodGroups.FRUTA)),
            Map.of());

    List<DietSuggestionCatalogFood> foods =
        List.of(
            food("Manzana", "Apple", FoodGroups.FRUTA, Unit.UNIT),
            food("Zanahoria", "Carrot", FoodGroups.VERDURA, Unit.KG));

    assertThat(DietSuggestionCalculator.calculate(HOUSEHOLD, targets, balanced, stocked, foods))
        .isEmpty();

    NutritionBalanceResult low =
        balance(
            group("FRUTA", "0", "14", NutritionBalanceStatus.LOW),
            group("VERDURA", "21", "21", NutritionBalanceStatus.BALANCED),
            group("OTROS", "0", "0", NutritionBalanceStatus.BALANCED));
    NutritionStockData emptyStock = NutritionStockData.empty();
    List<DietSuggestion> suggestions =
        DietSuggestionCalculator.calculate(HOUSEHOLD, targets, low, emptyStock, foods);
    // FRUTA solo tiene candidatos en UNIT y la configuración no define units; no se inventa.
    assertThat(suggestions).isEmpty();
  }

  @Test
  void picksFirstCandidateWithAnApplicableServingAndRoundsToThreeDecimals() {
    List<NutritionTargetConfig> targets = List.of(target("VERDURA", "21", null, "150", "1"));
    NutritionBalanceResult balance =
        balance(group("VERDURA", "20.5", "21", NutritionBalanceStatus.LOW));
    List<DietSuggestionCatalogFood> foods =
        List.of(
            food("Acelga", "Chard", FoodGroups.VERDURA, Unit.KG),
            food("Apio", "Celery", FoodGroups.VERDURA, Unit.UNIT),
            food("Brócoli", "Broccoli", FoodGroups.VERDURA, Unit.G));

    List<DietSuggestion> suggestions =
        DietSuggestionCalculator.calculate(
            HOUSEHOLD, targets, balance, NutritionStockData.empty(), foods);

    assertThat(suggestions).hasSize(1);
    DietSuggestion suggestion = suggestions.get(0);
    assertThat(suggestion.nameEs()).isEqualTo("Apio");
    assertThat(suggestion.unit()).isEqualTo(Unit.UNIT);
    assertThat(suggestion.quantity()).isEqualByComparingTo("0.5");
  }

  private static NutritionTargetConfig target(
      String group, String rations, String grams, String milliliters, String units) {
    return new NutritionTargetConfig(
        group,
        new BigDecimal(rations),
        new NutritionTargetConfig.Serving(
            grams == null ? null : new BigDecimal(grams),
            milliliters == null ? null : new BigDecimal(milliliters),
            units == null ? null : new BigDecimal(units)));
  }

  private static DietSuggestionCatalogFood food(
      String nameEs, String nameEn, String group, Unit unit) {
    return new DietSuggestionCatalogFood(UUID.randomUUID(), nameEs, nameEn, group, unit);
  }

  private static NutritionItemData item(UUID id, UUID householdId, UUID productId, ItemKind kind) {
    return new NutritionItemData(id, householdId, productId, kind, Unit.UNIT, null);
  }

  private static NutritionBalanceResult.GroupBalance group(
      String group, String rations, String target, NutritionBalanceStatus status) {
    return new NutritionBalanceResult.GroupBalance(
        group, new BigDecimal(rations), new BigDecimal(target), status);
  }

  private static NutritionBalanceResult balance(NutritionBalanceResult.GroupBalance... groups) {
    return new NutritionBalanceResult(
        java.time.LocalDate.of(2026, 1, 5),
        java.time.LocalDate.of(2026, 1, 11),
        false,
        7,
        List.of(groups),
        BigDecimal.ZERO,
        new NutritionBalanceResult.Totals(
            BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO),
        List.of());
  }
}
