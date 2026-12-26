package io.github.sentyee.despensa.stats.domain;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Datos de inventario que entrega el puerto de estadísticas: movimientos del periodo y metadatos de
 * lotes, productos (también borrados lógicamente) y grupos del catálogo.
 */
public record WasteInventoryData(
    List<WasteMovementRecord> movements,
    Map<UUID, WasteItemRecord> items,
    Map<UUID, WasteProductRecord> products,
    Map<UUID, String> catalogGroups) {

  public WasteInventoryData {
    movements = movements == null ? List.of() : List.copyOf(movements);
    items = items == null ? Map.of() : Map.copyOf(items);
    products = products == null ? Map.of() : Map.copyOf(products);
    catalogGroups = catalogGroups == null ? Map.of() : Map.copyOf(catalogGroups);
  }

  public static WasteInventoryData empty() {
    return new WasteInventoryData(List.of(), Map.of(), Map.of(), Map.of());
  }
}
