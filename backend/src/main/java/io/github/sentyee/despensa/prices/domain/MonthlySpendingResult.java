package io.github.sentyee.despensa.prices.domain;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.UUID;

/** Gasto de un mes natural sobre las líneas confirmadas de los tickets del hogar. */
public record MonthlySpendingResult(
    YearMonth month,
    LocalDate from,
    LocalDate to,
    BigDecimal total,
    int lineCount,
    List<StoreTotal> byStore,
    List<GroupTotal> byGroup) {

  public record StoreTotal(UUID storeId, String storeName, BigDecimal total) {}

  public record GroupTotal(String group, BigDecimal total) {}
}
