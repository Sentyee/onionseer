package io.github.sentyee.despensa.common.domain;

/**
 * El rango de fechas de precios no es válido: alguna fecha no es ISO {@code YYYY-MM-DD} o la fecha
 * inicial es posterior a la final. Se traduce a 400.
 */
public class InvalidPriceRangeException extends RuntimeException {

  public InvalidPriceRangeException() {
    super("invalid price range");
  }
}
