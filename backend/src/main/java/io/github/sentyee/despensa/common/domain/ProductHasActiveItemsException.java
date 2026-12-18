package io.github.sentyee.despensa.common.domain;

/** Se intenta borrar un producto que todavía tiene lotes activos. Se traduce a HTTP 409. */
public class ProductHasActiveItemsException extends RuntimeException {

  public ProductHasActiveItemsException() {
    super("product has active items");
  }
}
