package io.github.sentyee.despensa.receipts.service.parser;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** Resultado de aplicar un parser al texto OCR de un ticket. Nunca crea lotes ni observaciones. */
public record ParsedReceipt(
    String parserKey,
    String storeName,
    LocalDate purchasedAt,
    BigDecimal total,
    List<ParsedReceiptLine> lines) {}
