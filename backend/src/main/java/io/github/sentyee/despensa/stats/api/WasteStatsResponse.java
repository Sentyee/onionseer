package io.github.sentyee.despensa.stats.api;

import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Estadísticas de desperdicio del periodo con valor estimado por el último precio del hogar. */
@Schema(
    description =
        "Consumo y descarte del hogar en un rango de fechas local, con valor estimado usando solo"
            + " observaciones de precio confirmadas del propio hogar")
public record WasteStatsResponse(
    @Schema(description = "Primer día local inclusivo del periodo") LocalDate from,
    @Schema(description = "Último día local inclusivo del periodo") LocalDate to,
    @Schema(description = "Número de movimientos CONSUME considerados") int consumedMovements,
    @Schema(description = "Número de movimientos DISCARD considerados") int discardedMovements,
    @Schema(description = "Cantidades por unidad en orden G, KG, ML, L, UNIT")
        List<UnitQuantity> byUnit,
    @Schema(description = "Valor estimado consumido, descartado y tasa de desperdicio")
        EstimatedValue estimatedValue,
    @Schema(description = "Desglose por grupo de alimentos en orden canónico")
        List<GroupBreakdown> byGroup,
    @Schema(description = "Hasta 5 descartes agregados por producto y unidad")
        List<TopDiscarded> topDiscarded) {

  @Schema(description = "Cantidades consumidas y descartadas de una unidad")
  public record UnitQuantity(
      @Schema(description = "Unidad del lote: G, KG, ML, L o UNIT") String unit,
      @Schema(description = "Cantidad consumida (3 decimales)") BigDecimal consumedQuantity,
      @Schema(description = "Cantidad descartada (3 decimales)") BigDecimal discardedQuantity) {}

  @Schema(description = "Valor estimado del periodo y movimientos sin precio aplicable")
  public record EstimatedValue(
      @Schema(description = "Valor estimado de lo consumido (2 decimales)") BigDecimal consumed,
      @Schema(description = "Valor estimado de lo descartado (2 decimales)") BigDecimal discarded,
      @Schema(
              description =
                  "Descartado / (consumido + descartado), 4 decimales; null si el denominador es 0")
          BigDecimal wasteRate,
      @Schema(description = "Movimientos CONSUME sin observación de precio aplicable")
          int unpricedConsumedMovements,
      @Schema(description = "Movimientos DISCARD sin observación de precio aplicable")
          int unpricedDiscardedMovements) {}

  @Schema(description = "Consumo y descarte de un grupo de alimentos")
  public record GroupBreakdown(
      @Schema(description = "Grupo resuelto, PLATO_PREPARADO o SIN_CLASIFICAR") String group,
      @Schema(description = "Movimientos CONSUME del grupo") int consumedMovements,
      @Schema(description = "Movimientos DISCARD del grupo") int discardedMovements,
      @Schema(description = "Valor estimado consumido del grupo (2 decimales)")
          BigDecimal consumedValue,
      @Schema(description = "Valor estimado descartado del grupo (2 decimales)")
          BigDecimal discardedValue) {}

  @Schema(description = "Descarte agregado por producto y unidad")
  public record TopDiscarded(
      @Schema(description = "Producto descartado; null para platos preparados o no resueltos")
          UUID productId,
      @Schema(description = "Nombre del producto; null para platos preparados o no resueltos")
          String name,
      @Schema(description = "Grupo resuelto, PLATO_PREPARADO o SIN_CLASIFICAR") String group,
      @Schema(description = "Unidad del lote: G, KG, ML, L o UNIT") String unit,
      @Schema(description = "Cantidad descartada (3 decimales)") BigDecimal discardedQuantity,
      @Schema(description = "Valor estimado descartado; null si ningún descarte tiene precio")
          BigDecimal estimatedValue) {}
}
