package io.github.sentyee.despensa.nutrition.domain;

import java.math.BigDecimal;

/**
 * Objetivo semanal y equivalencias de una ración para un grupo de alimentos. Es la configuración
 * validada de 6a en una forma que el motor puro puede consumir sin depender de la API.
 */
public record NutritionTargetConfig(String group, BigDecimal weeklyTargetRations, Serving serving) {

  /**
   * Cantidad de alimento que equivale a una ración en cada familia de unidades. Puede faltar alguna
   * familia; el motor nunca inventa densidades.
   */
  public record Serving(BigDecimal grams, BigDecimal milliliters, BigDecimal units) {}
}
