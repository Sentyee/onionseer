package io.github.sentyee.despensa.common.domain;

/**
 * Datos incoherentes de un ticket (por ejemplo, falta la tienda o la fecha al confirmar, una unidad
 * de lote no coincide con el producto o una línea no lleva producto). Se traduce a HTTP 400.
 */
public class InvalidReceiptDataException extends RuntimeException {

  private final String field;

  public InvalidReceiptDataException() {
    this(null);
  }

  public InvalidReceiptDataException(String field) {
    super("invalid receipt data");
    this.field = field;
  }

  public String getField() {
    return field;
  }
}
