package io.github.sentyee.despensa.nutrition.domain;

/** Motivo de una sugerencia de compra equilibrada. */
public enum DietSuggestionReason {
  /** El grupo está por debajo de su objetivo semanal (desde el viernes o semana cerrada). */
  LOW,
  /** No hay stock activo del grupo en la despensa. */
  NO_STOCK
}
