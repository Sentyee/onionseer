package io.github.sentyee.despensa.common.domain;

/**
 * El periodo semanal solicitado no es válido: no es lunes, está en el futuro o es anterior a 4
 * semanas atrás. Se traduce a 400.
 */
public class InvalidNutritionPeriodException extends RuntimeException {

  public InvalidNutritionPeriodException() {
    super("invalid nutrition period");
  }
}
