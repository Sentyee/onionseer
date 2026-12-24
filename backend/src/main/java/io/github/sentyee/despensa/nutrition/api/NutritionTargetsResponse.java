package io.github.sentyee.despensa.nutrition.api;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

/**
 * Configuración nutricional que la app cachea en SQLite para calcular la dieta sin red. Los
 * objetivos se expresan en raciones semanales por grupo de alimentos.
 */
public record NutritionTargetsResponse(
    String version, Instant updatedAt, List<GroupTarget> groups) {

  public record GroupTarget(String group, BigDecimal weeklyTargetRations, Serving serving) {}

  public record Serving(BigDecimal grams, BigDecimal milliliters, BigDecimal units) {}
}
