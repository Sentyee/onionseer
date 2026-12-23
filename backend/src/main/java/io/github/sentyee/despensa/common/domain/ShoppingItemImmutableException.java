package io.github.sentyee.despensa.common.domain;

/** Se intenta editar o borrar un ítem de la lista ya comprado (historial inmutable). 409. */
public class ShoppingItemImmutableException extends RuntimeException {

  public ShoppingItemImmutableException() {
    super("shopping item is immutable once bought");
  }
}
