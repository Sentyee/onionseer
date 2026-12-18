package io.github.sentyee.despensa.common.domain;

/**
 * Se intenta consumir o descartar más cantidad de la que queda en el lote. Se traduce a HTTP 409.
 */
public class InsufficientQuantityException extends RuntimeException {

  public InsufficientQuantityException() {
    super("insufficient quantity");
  }
}
