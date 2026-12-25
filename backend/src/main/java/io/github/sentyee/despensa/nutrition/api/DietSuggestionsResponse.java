package io.github.sentyee.despensa.nutrition.api;

import io.github.sentyee.despensa.inventory.domain.Unit;
import io.github.sentyee.despensa.nutrition.domain.DietSuggestionReason;
import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * Sugerencias deterministas de compra para equilibrar la dieta del hogar en la semana en curso,
 * calculadas con el equilibrio semanal, el stock activo y el catálogo global de alimentos.
 */
@Schema(description = "Sugerencias deterministas de compra para equilibrar la dieta del hogar")
public record DietSuggestionsResponse(
    @Schema(description = "Lunes de la semana natural en curso en la zona horaria del hogar")
        LocalDate weekStart,
    @Schema(description = "Domingo de la semana natural en curso en la zona horaria del hogar")
        LocalDate weekEnd,
    @Schema(description = "true porque la evaluación corresponde a la semana en curso")
        boolean inProgress,
    @Schema(description = "Días transcurridos de la semana en curso: 1..7") int elapsedDays,
    @Schema(description = "Una sugerencia como máximo por grupo deficitario o sin stock")
        List<Suggestion> suggestions) {

  @Schema(description = "Alimento candidato propuesto y cantidad orientativa en su unidad")
  public record Suggestion(
      @Schema(description = "Grupo de alimentos que se quiere cubrir") String group,
      @Schema(description = "LOW si el grupo va bajo el objetivo semanal; NO_STOCK si falta stock")
          DietSuggestionReason reason,
      @Schema(description = "Alimento del catálogo que se propone comprar") UUID foodCatalogId,
      @Schema(description = "Nombre del alimento en español") String nameEs,
      @Schema(description = "Nombre del alimento en inglés") String nameEn,
      @Schema(description = "Cantidad orientativa derivada de las equivalencias de ración")
          BigDecimal quantity,
      @Schema(description = "Unidad de la cantidad propuesta (unidad por defecto del alimento)")
          Unit unit) {}
}
