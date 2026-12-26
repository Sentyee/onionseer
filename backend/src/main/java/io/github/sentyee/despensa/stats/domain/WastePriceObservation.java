package io.github.sentyee.despensa.stats.domain;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

/** Observación de precio del propio hogar aplicable a la valoración estimada de desperdicio. */
public record WastePriceObservation(
    UUID productId,
    LocalDate observedOn,
    UUID receiptLineId,
    BigDecimal normalizedPrice,
    WasteBaseUnit baseUnit) {}
