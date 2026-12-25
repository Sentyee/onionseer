package io.github.sentyee.despensa.receipts.api;

import io.github.sentyee.despensa.receipts.domain.ReceiptStatus;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** Resumen para el listado (sin texto OCR ni líneas). */
public record ReceiptSummaryResponse(
    UUID id,
    UUID storeId,
    String storeName,
    LocalDate purchasedAt,
    BigDecimal total,
    ReceiptStatus status,
    String parserKey,
    Instant createdAt,
    Instant updatedAt,
    Instant confirmedAt) {}
