package io.github.sentyee.despensa.prices.domain;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Historial de un producto ordenado por fecha descendente. */
public record PriceHistoryResult(
    UUID productId,
    String productName,
    String foodGroup,
    LocalDate from,
    LocalDate to,
    List<Observation> observations) {

  public record Observation(
      UUID receiptLineId,
      UUID storeId,
      String storeName,
      LocalDate observedOn,
      BigDecimal unitPrice,
      BigDecimal normalizedPrice,
      PriceBaseUnit baseUnit) {}
}
