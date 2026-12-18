package io.github.sentyee.despensa.inventory.domain;

/** Tipo de movimiento del historial de un lote. */
public enum MovementType {
  ADD,
  CONSUME,
  DISCARD,
  MOVE,
  OPEN,
  THAW,
  ADJUST
}
