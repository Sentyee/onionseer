package io.github.sentyee.despensa.inventory.service;

import java.time.Instant;
import java.util.UUID;

/**
 * Puerto que el módulo inventory invoca para recalcular la lista automática de la compra. Lo
 * implementa el módulo shopping. Se llama dentro de la misma transacción que la mutación del
 * inventario/producto, con la fila del hogar ya bloqueada y el instante del servidor ya obtenido.
 */
public interface ShoppingRecalculationPort {

  /** Recalcula todos los ítems AUTO_PRIORITY del hogar tras un cambio de inventario o producto. */
  void recalculate(UUID householdId, UUID actor, Instant now);

  /**
   * Cancela los ítems AUTO_PRIORITY pendientes de un producto al borrarlo desde el push de sync,
   * sin generar ni tocar automáticos de otros productos.
   */
  void cancelPendingAutomaticItems(UUID householdId, UUID productId, UUID actor, Instant now);
}
