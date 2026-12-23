package io.github.sentyee.despensa.sync.domain;

/**
 * Motivos de rechazo de un cambio del push. Son códigos estables que la app traduce a es/en; nunca
 * texto libre. Un cambio rechazado no se reintenta: el pull siguiente reconcilia el estado local.
 */
public enum SyncRejectReason {
  /** El payload no tiene la forma esperada o incumple las reglas del recurso. */
  INVALID_PAYLOAD,
  /** El recurso o alguno de los que referencia no existe en este hogar (incluye UUID ajenos). */
  NOT_FOUND,
  /** No se puede borrar un producto que todavía tiene lotes activos. */
  PRODUCT_HAS_ACTIVE_ITEMS,
  /** Los movimientos son append-only: no se editan ni se borran. */
  MOVEMENT_IMMUTABLE,
  /** Ya existe otro shopping_item PENDING del mismo producto en el hogar. */
  SHOPPING_ITEM_DUPLICATE,
  /** Un shopping_item BOUGHT es historial de solo lectura: no se edita ni se borra. */
  SHOPPING_ITEM_IMMUTABLE
}
