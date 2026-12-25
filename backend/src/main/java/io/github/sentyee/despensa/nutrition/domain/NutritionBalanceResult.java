package io.github.sentyee.despensa.nutrition.domain;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/**
 * Resultado puro del equilibrio semanal. La API expone la parte común (semana, grupos y {@code
 * unclassifiedRations}); los totales y avisos quedan disponibles para la app y pruebas.
 */
public record NutritionBalanceResult(
    LocalDate weekStart,
    LocalDate weekEnd,
    boolean inProgress,
    int elapsedDays,
    List<GroupBalance> groups,
    BigDecimal unclassifiedRations,
    Totals totals,
    List<Warning> warnings) {

  public record GroupBalance(
      String group, BigDecimal rations, BigDecimal targetRations, NutritionBalanceStatus status) {}

  public record Totals(
      BigDecimal classifiedRations,
      BigDecimal unclassifiedRations,
      BigDecimal totalRations,
      BigDecimal targetRations) {}

  public record Warning(WarningCode code, int count) {}

  public enum WarningCode {
    UNCLASSIFIED_CONSUMPTIONS,
    UNCONVERTIBLE_CONSUMPTIONS
  }
}
