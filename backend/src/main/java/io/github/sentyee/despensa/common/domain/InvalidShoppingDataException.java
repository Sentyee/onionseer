package io.github.sentyee.despensa.common.domain;

/**
 * Datos incoherentes de un ítem de la lista (por ejemplo, unidad que no cuadra con el producto).
 */
public class InvalidShoppingDataException extends RuntimeException {

  public InvalidShoppingDataException() {
    super("invalid shopping data");
  }
}
