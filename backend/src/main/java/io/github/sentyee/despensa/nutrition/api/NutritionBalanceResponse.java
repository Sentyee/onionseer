package io.github.sentyee.despensa.nutrition.api;

import io.github.sentyee.despensa.nutrition.domain.NutritionBalanceStatus;
import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** Equilibrio semanal de raciones por grupo de alimentos frente al objetivo semanal completo. */
@Schema(description = "Equilibrio semanal de la dieta por grupos de alimentos")
public record NutritionBalanceResponse(
    @Schema(description = "Lunes de la semana natural en la zona horaria del hogar")
        LocalDate weekStart,
    @Schema(description = "Domingo de la semana natural en la zona horaria del hogar")
        LocalDate weekEnd,
    @Schema(description = "true si la semana consultada es la semana en curso del hogar")
        boolean inProgress,
    @Schema(description = "Días transcurridos de la semana: 1..7 en curso y 7 en semanas cerradas")
        int elapsedDays,
    @Schema(description = "Un elemento por grupo de alimentos en el orden de la configuración")
        List<GroupBalance> groups,
    @Schema(description = "Raciones estimadas de consumos sin grupo resoluble o sin equivalencia")
        BigDecimal unclassifiedRations) {

  @Schema(description = "Raciones consumidas frente al objetivo semanal completo de un grupo")
  public record GroupBalance(
      @Schema(description = "Grupo de alimentos") String group,
      @Schema(description = "Raciones estimadas consumidas en la semana") BigDecimal rations,
      @Schema(description = "Objetivo semanal completo, sin prorratear") BigDecimal targetRations,
      @Schema(
              description =
                  "IN_PROGRESS de lunes a jueves en la semana en curso; LOW, BALANCED o HIGH después")
          NutritionBalanceStatus status) {}
}
