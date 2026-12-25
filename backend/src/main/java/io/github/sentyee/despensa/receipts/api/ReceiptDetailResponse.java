package io.github.sentyee.despensa.receipts.api;

import io.github.sentyee.despensa.receipts.domain.ReceiptStatus;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Detalle completo del ticket con texto OCR y líneas ordenadas. */
public record ReceiptDetailResponse(
    UUID id,
    UUID storeId,
    String storeName,
    LocalDate purchasedAt,
    BigDecimal total,
    String rawOcrText,
    ReceiptStatus status,
    String parserKey,
    UUID uploadedBy,
    UUID confirmedBy,
    Instant createdAt,
    Instant updatedAt,
    Instant confirmedAt,
    List<ReceiptLineResponse> lines) {}
