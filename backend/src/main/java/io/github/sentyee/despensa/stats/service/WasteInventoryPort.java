package io.github.sentyee.despensa.stats.service;

import io.github.sentyee.despensa.stats.domain.WasteInventoryData;
import java.time.Instant;
import java.util.UUID;

/**
 * Datos de inventario para las estadísticas de desperdicio. Lo implementa inventory (dueño de
 * movimientos, lotes, productos y catálogo); stats no accede a sus repositorios.
 */
public interface WasteInventoryPort {

  /**
   * Movimientos {@code CONSUME}/{@code DISCARD} del hogar con {@code createdAt} en el rango
   * semiabierto {@code [fromInclusive, toExclusive)}, junto con los metadatos de sus lotes,
   * productos (incluidos borrados lógicos) y grupos del catálogo.
   */
  WasteInventoryData load(UUID householdId, Instant fromInclusive, Instant toExclusive);
}
