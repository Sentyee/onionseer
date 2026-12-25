package io.github.sentyee.despensa.prices.api;

import io.github.sentyee.despensa.prices.domain.PriceBaseUnit;
import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Historial de precios observados de un producto en los tickets confirmados del hogar. */
@Schema(description = "Historial de precios de un producto en el hogar")
public record PriceHistoryResponse(
    @Schema(description = "Identificador del producto") UUID productId,
    @Schema(description = "Nombre del producto") String productName,
    @Schema(description = "Grupo de alimentos resuelto o SIN_CLASIFICAR") String foodGroup,
    @Schema(description = "Fecha inicial inclusiva del filtro, si se indicó") LocalDate from,
    @Schema(description = "Fecha final inclusiva del filtro, si se indicó") LocalDate to,
    @Schema(description = "Observaciones ordenadas por fecha descendente")
        List<Observation> observations) {

  @Schema(description = "Precio observado en una línea de ticket confirmado")
  public record Observation(
      @Schema(description = "Línea de ticket que originó la observación") UUID receiptLineId,
      @Schema(description = "Tienda donde se compró") UUID storeId,
      @Schema(description = "Nombre de la tienda") String storeName,
      @Schema(description = "Fecha de compra") LocalDate observedOn,
      @Schema(description = "Precio unitario impreso o calculado en la línea (2 decimales)")
          BigDecimal unitPrice,
      @Schema(description = "Precio normalizado por unidad base (4 decimales)")
          BigDecimal normalizedPrice,
      @Schema(description = "Unidad base: KG, L o UNIT") PriceBaseUnit baseUnit) {}
}
