package io.github.sentyee.despensa.stats.domain;

import io.github.sentyee.despensa.inventory.domain.Unit;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Resultado puro de las estadísticas de desperdicio de un rango de fechas local del hogar. */
public record WasteStatsResult(
    LocalDate from,
    LocalDate to,
    int consumedMovements,
    int discardedMovements,
    List<UnitQuantity> byUnit,
    EstimatedValue estimatedValue,
    List<GroupBreakdown> byGroup,
    List<TopDiscarded> topDiscarded) {

  public record UnitQuantity(
      Unit unit, BigDecimal consumedQuantity, BigDecimal discardedQuantity) {}

  public record EstimatedValue(
      BigDecimal consumed,
      BigDecimal discarded,
      BigDecimal wasteRate,
      int unpricedConsumedMovements,
      int unpricedDiscardedMovements) {}

  public record GroupBreakdown(
      String group,
      int consumedMovements,
      int discardedMovements,
      BigDecimal consumedValue,
      BigDecimal discardedValue) {}

  public record TopDiscarded(
      UUID productId,
      String name,
      String group,
      Unit unit,
      BigDecimal discardedQuantity,
      BigDecimal estimatedValue) {}
}
