package io.github.sentyee.despensa.prices.api;

import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Gasto de un mes natural sobre las líneas confirmadas de los tickets del hogar. */
@Schema(description = "Gasto mensual de líneas confirmadas por tienda y grupo de alimentos")
public record MonthlySpendingResponse(
    @Schema(description = "Mes consultado en formato YYYY-MM") String month,
    @Schema(description = "Primer día del mes") LocalDate from,
    @Schema(description = "Último día del mes") LocalDate to,
    @Schema(description = "Suma de importes de líneas confirmadas") BigDecimal total,
    @Schema(description = "Número de líneas confirmadas consideradas") int lineCount,
    @Schema(description = "Gasto por tienda, de mayor a menor") List<StoreSpending> byStore,
    @Schema(description = "Gasto por grupo de alimentos en orden canónico")
        List<GroupSpending> byGroup) {

  @Schema(description = "Gasto de una tienda en el mes")
  public record StoreSpending(
      @Schema(description = "Tienda") UUID storeId,
      @Schema(description = "Nombre de la tienda") String storeName,
      @Schema(description = "Importe total de líneas confirmadas") BigDecimal total) {}

  @Schema(description = "Gasto de un grupo de alimentos en el mes")
  public record GroupSpending(
      @Schema(description = "Grupo resuelto o SIN_CLASIFICAR") String group,
      @Schema(description = "Importe total de líneas confirmadas") BigDecimal total) {}
}
