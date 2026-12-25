package io.github.sentyee.despensa.nutrition.service;

import io.github.sentyee.despensa.nutrition.domain.NutritionLedgerData;
import java.time.Instant;
import java.util.UUID;

/**
 * Puerto del módulo nutrition hacia el inventario. Evita que nutrition dependa de repositorios de
 * inventory/catalog; lo implementa {@code InventoryNutritionLedgerAdapter}.
 */
public interface NutritionLedgerPort {

  /**
   * Carga los consumos cuya marca está en {@code [fromInclusive, toExclusive)}, los movimientos de
   * cantidad de sus lotes y los lotes/productos/grupos necesarios para resolver y convertir.
   */
  NutritionLedgerData load(UUID householdId, Instant fromInclusive, Instant toExclusive);
}
