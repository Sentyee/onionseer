package io.github.sentyee.despensa.nutrition.domain;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Datos ya cargados por el puerto de inventario para calcular el equilibrio: consumos de la semana,
 * historial de cantidades de los lotes implicados, lotes, productos y grupos de alimentos del
 * catálogo. El motor puro filtra por hogar, tipo y fecha local.
 */
public record NutritionLedgerData(
    List<NutritionMovementData> weekConsumeMovements,
    List<NutritionMovementData> itemMovements,
    Map<UUID, NutritionItemData> items,
    Map<UUID, NutritionProductData> products,
    Map<UUID, String> catalogFoodGroups) {

  public static NutritionLedgerData empty() {
    return new NutritionLedgerData(List.of(), List.of(), Map.of(), Map.of(), Map.of());
  }
}
