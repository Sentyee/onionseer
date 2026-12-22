package io.github.sentyee.despensa.common.domain;

/** El instante {@code since} recibido no tiene formato ISO-8601 válido. Se traduce a 400. */
public class InvalidCatalogQueryException extends RuntimeException {

  public InvalidCatalogQueryException() {
    super("invalid catalog query");
  }
}
