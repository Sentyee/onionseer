package io.github.sentyee.despensa.common.domain;

/** Se intenta crear o mover un ítem de la lista a un producto que ya tiene un pendiente. 409. */
public class ShoppingItemDuplicateException extends RuntimeException {

  public ShoppingItemDuplicateException() {
    super("shopping item duplicate for product");
  }
}
