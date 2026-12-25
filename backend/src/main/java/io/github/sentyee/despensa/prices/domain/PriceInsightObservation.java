package io.github.sentyee.despensa.prices.domain;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

/** Observación ya registrada, en forma pura para los calculadores de precios. */
public record PriceInsightObservation(
    UUID receiptLineId,
    UUID productId,
    UUID storeId,
    LocalDate observedOn,
    BigDecimal unitPrice,
    BigDecimal totalPrice,
    BigDecimal normalizedPrice,
    PriceBaseUnit baseUnit) {}
