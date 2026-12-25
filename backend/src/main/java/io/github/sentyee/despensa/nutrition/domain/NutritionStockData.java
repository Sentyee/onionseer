package io.github.sentyee.despensa.nutrition.domain;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Lotes con stock activo del hogar (no borrados y con cantidad mayor que cero) junto con los
 * productos y grupos del catálogo necesarios para resolver a qué grupo pertenece cada uno.
 */
public record NutritionStockData(
    List<NutritionItemData> activeItems,
    Map<UUID, NutritionProductData> products,
    Map<UUID, String> catalogFoodGroups) {

  public static NutritionStockData empty() {
    return new NutritionStockData(List.of(), Map.of(), Map.of());
  }
}
