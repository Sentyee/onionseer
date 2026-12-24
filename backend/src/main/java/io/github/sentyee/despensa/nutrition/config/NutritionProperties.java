package io.github.sentyee.despensa.nutrition.config;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Configuración versionada de los objetivos semanales por grupo de alimentos y de las equivalencias
 * de una ración. Los valores son configuración del backend, no una tabla.
 */
@ConfigurationProperties(prefix = "nutrition")
public record NutritionProperties(String version, Instant updatedAt, List<GroupTarget> groups) {

  public record GroupTarget(String group, BigDecimal weeklyTargetRations, Serving serving) {}

  /**
   * Cantidad de alimento que equivale a una ración en cada familia de unidades. Puede faltar alguna
   * familia; al menos una debe estar presente y ser mayor que cero.
   */
  public record Serving(BigDecimal grams, BigDecimal milliliters, BigDecimal units) {}
}
