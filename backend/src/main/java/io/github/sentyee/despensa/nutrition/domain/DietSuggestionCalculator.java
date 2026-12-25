package io.github.sentyee.despensa.nutrition.domain;

import io.github.sentyee.despensa.catalog.domain.FoodGroups;
import io.github.sentyee.despensa.inventory.domain.ItemKind;
import io.github.sentyee.despensa.inventory.domain.Unit;
import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Calcula sugerencias de compra deterministas a partir del equilibrio semanal, del stock activo del
 * hogar y del catálogo de alimentos. No inventa datos: la cantidad propuesta sale de las
 * equivalencias de ración configuradas por grupo y del déficit semanal (o de una ración cuando solo
 * falta stock); si un grupo no tiene alimentos candidatos con equivalencia para su unidad, se
 * omite. Se incluye un único alimento candidato por grupo, ordenado por {@code nameEs} y UUID.
 */
public final class DietSuggestionCalculator {

  private static final BigDecimal THOUSAND = new BigDecimal("1000");
  private static final MathContext DIVISION_CONTEXT = MathContext.DECIMAL128;
  private static final BigDecimal MAX_QUANTITY = new BigDecimal("999999999.999");
  private static final BigDecimal ONE_RATION = BigDecimal.ONE;

  private DietSuggestionCalculator() {}

  public static List<DietSuggestion> calculate(
      UUID householdId,
      List<NutritionTargetConfig> targets,
      NutritionBalanceResult balance,
      NutritionStockData stock,
      List<DietSuggestionCatalogFood> catalogFoods) {
    Map<String, NutritionBalanceResult.GroupBalance> balanceByGroup = new LinkedHashMap<>();
    for (NutritionBalanceResult.GroupBalance group : balance.groups()) {
      balanceByGroup.put(group.group(), group);
    }

    Set<String> stockedGroups = stockedGroups(householdId, stock);
    Map<String, List<DietSuggestionCatalogFood>> foodsByGroup = new LinkedHashMap<>();
    if (catalogFoods != null) {
      List<DietSuggestionCatalogFood> sorted = new ArrayList<>();
      for (DietSuggestionCatalogFood food : catalogFoods) {
        if (food != null
            && food.id() != null
            && food.foodGroup() != null
            && food.defaultUnit() != null) {
          sorted.add(food);
        }
      }
      sorted.sort(
          Comparator.comparing(
                  DietSuggestionCatalogFood::nameEs,
                  Comparator.nullsLast(Comparator.naturalOrder()))
              .thenComparing(food -> food.id().toString()));
      for (DietSuggestionCatalogFood food : sorted) {
        foodsByGroup.computeIfAbsent(food.foodGroup(), key -> new ArrayList<>()).add(food);
      }
    }

    List<DietSuggestion> suggestions = new ArrayList<>();
    for (NutritionTargetConfig target : targets) {
      if (target.weeklyTargetRations() == null || target.weeklyTargetRations().signum() <= 0) {
        continue;
      }
      NutritionBalanceResult.GroupBalance group = balanceByGroup.get(target.group());
      if (group == null) {
        continue;
      }
      boolean low = group.status() == NutritionBalanceStatus.LOW;
      boolean noStock = !stockedGroups.contains(target.group());
      if (!low && !noStock) {
        continue;
      }
      BigDecimal rationsToCover =
          low ? target.weeklyTargetRations().subtract(group.rations()) : ONE_RATION;
      if (rationsToCover == null || rationsToCover.signum() <= 0) {
        continue;
      }
      for (DietSuggestionCatalogFood food : foodsByGroup.getOrDefault(target.group(), List.of())) {
        BigDecimal perRation = servingAmount(food.defaultUnit(), target.serving());
        if (perRation == null || perRation.signum() <= 0) {
          continue;
        }
        BigDecimal quantity = normalize(rationsToCover.multiply(perRation, DIVISION_CONTEXT));
        if (quantity == null || quantity.signum() <= 0 || quantity.compareTo(MAX_QUANTITY) > 0) {
          continue;
        }
        suggestions.add(
            new DietSuggestion(
                target.group(),
                low ? DietSuggestionReason.LOW : DietSuggestionReason.NO_STOCK,
                food.id(),
                food.nameEs(),
                food.nameEn(),
                quantity,
                food.defaultUnit()));
        break;
      }
    }
    return List.copyOf(suggestions);
  }

  private static Set<String> stockedGroups(UUID householdId, NutritionStockData stock) {
    Set<String> groups = new HashSet<>();
    if (stock == null || stock.activeItems() == null) {
      return groups;
    }
    Map<UUID, NutritionProductData> products =
        stock.products() == null ? Map.of() : stock.products();
    Map<UUID, String> catalogGroups =
        stock.catalogFoodGroups() == null ? Map.of() : stock.catalogFoodGroups();
    for (NutritionItemData item : stock.activeItems()) {
      String group = resolveGroup(householdId, item, products, catalogGroups);
      if (group != null) {
        groups.add(group);
      }
    }
    return groups;
  }

  private static String resolveGroup(
      UUID householdId,
      NutritionItemData item,
      Map<UUID, NutritionProductData> products,
      Map<UUID, String> catalogGroups) {
    if (item == null || !householdId.equals(item.householdId())) {
      return null;
    }
    if (item.kind() == ItemKind.PREPARED_DISH) {
      return FoodGroups.PLATO_PREPARADO;
    }
    if (item.kind() != ItemKind.INGREDIENT || item.productId() == null) {
      return null;
    }
    NutritionProductData product = products.get(item.productId());
    if (product == null || !householdId.equals(product.householdId())) {
      return null;
    }
    if (product.catalogFoodId() != null) {
      String catalogGroup = catalogGroups.get(product.catalogFoodId());
      if (FoodGroups.isValid(catalogGroup)) {
        return catalogGroup;
      }
    }
    return FoodGroups.isValid(product.foodGroup()) ? product.foodGroup() : null;
  }

  private static BigDecimal servingAmount(Unit unit, NutritionTargetConfig.Serving serving) {
    if (unit == null || serving == null) {
      return null;
    }
    return switch (unit) {
      case UNIT -> serving.units();
      case G -> serving.grams();
      case KG ->
          serving.grams() == null ? null : serving.grams().divide(THOUSAND, DIVISION_CONTEXT);
      case ML -> serving.milliliters();
      case L ->
          serving.milliliters() == null
              ? null
              : serving.milliliters().divide(THOUSAND, DIVISION_CONTEXT);
    };
  }

  private static BigDecimal normalize(BigDecimal value) {
    BigDecimal rounded = value.setScale(3, RoundingMode.HALF_UP);
    BigDecimal stripped = rounded.stripTrailingZeros();
    if (stripped.scale() < 0) {
      stripped = stripped.setScale(0);
    }
    return stripped.signum() == 0 ? BigDecimal.ZERO : stripped;
  }
}
