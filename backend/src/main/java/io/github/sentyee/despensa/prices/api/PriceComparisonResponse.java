package io.github.sentyee.despensa.prices.api;

import io.github.sentyee.despensa.prices.domain.PriceBaseUnit;
import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Comparativa por tienda de un producto, agrupada por unidad base. */
@Schema(description = "Comparativa de precios por tienda y unidad base")
public record PriceComparisonResponse(
    @Schema(description = "Identificador del producto") UUID productId,
    @Schema(description = "Nombre del producto") String productName,
    @Schema(description = "Grupo de alimentos resuelto o SIN_CLASIFICAR") String foodGroup,
    @Schema(description = "Fecha inicial inclusiva del filtro, si se indicó") LocalDate from,
    @Schema(description = "Fecha final inclusiva del filtro, si se indicó") LocalDate to,
    @Schema(description = "Grupos por unidad base, en orden KG, L, UNIT")
        List<BaseUnitGroup> groups) {

  @Schema(description = "Comparativa de tiendas para una unidad base; nunca mezcla unidades")
  public record BaseUnitGroup(
      @Schema(description = "Unidad base: KG, L o UNIT") PriceBaseUnit baseUnit,
      @Schema(description = "Menor precio normalizado más reciente del grupo (4 decimales)")
          BigDecimal cheapestNormalizedPrice,
      @Schema(description = "Tiendas ordenadas de más barata a más cara")
          List<StorePrice> stores) {}

  @Schema(description = "Resumen de precios de una tienda para una unidad base")
  public record StorePrice(
      @Schema(description = "Tienda") UUID storeId,
      @Schema(description = "Nombre de la tienda") String storeName,
      @Schema(description = "Precio normalizado de la observación más reciente (4 decimales)")
          BigDecimal latestNormalizedPrice,
      @Schema(description = "Precio unitario de la observación más reciente (2 decimales)")
          BigDecimal latestUnitPrice,
      @Schema(description = "Fecha de la observación más reciente") LocalDate latestObservedOn,
      @Schema(description = "Media de precios normalizados en el rango (4 decimales)")
          BigDecimal averageNormalizedPrice,
      @Schema(description = "Número de observaciones consideradas") int observationCount,
      @Schema(description = "true si su último precio es el mínimo del grupo") boolean cheapest) {}
}
