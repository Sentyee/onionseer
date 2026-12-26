package io.github.sentyee.despensa.common.domain;

/**
 * El rango de fechas de las estadísticas no es válido: falta uno de los extremos, alguna fecha no
 * es ISO {@code YYYY-MM-DD}, la fecha inicial es posterior a la final o el rango supera 366 días.
 * Se traduce a 400.
 */
public class InvalidStatsRangeException extends RuntimeException {

  public InvalidStatsRangeException() {
    super("invalid stats range");
  }
}
