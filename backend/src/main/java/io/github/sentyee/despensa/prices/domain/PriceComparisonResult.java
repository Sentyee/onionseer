package io.github.sentyee.despensa.prices.domain;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Comparativa por tienda de un producto, separada por unidad base. */
public record PriceComparisonResult(
    UUID productId,
    String productName,
    String foodGroup,
    LocalDate from,
    LocalDate to,
    List<BaseUnitGroup> groups) {

  public record BaseUnitGroup(
      PriceBaseUnit baseUnit, BigDecimal cheapestNormalizedPrice, List<StorePrice> stores) {}

  public record StorePrice(
      UUID storeId,
      String storeName,
      BigDecimal latestNormalizedPrice,
      BigDecimal latestUnitPrice,
      LocalDate latestObservedOn,
      BigDecimal averageNormalizedPrice,
      int observationCount,
      boolean cheapest) {}
}
