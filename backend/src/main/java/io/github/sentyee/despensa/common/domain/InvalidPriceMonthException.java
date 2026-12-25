package io.github.sentyee.despensa.common.domain;

/**
 * El mes solicitado para el gasto no tiene el formato {@code YYYY-MM} o no representa un mes de
 * calendario válido. Se traduce a 400.
 */
public class InvalidPriceMonthException extends RuntimeException {

  public InvalidPriceMonthException() {
    super("invalid price month");
  }
}
