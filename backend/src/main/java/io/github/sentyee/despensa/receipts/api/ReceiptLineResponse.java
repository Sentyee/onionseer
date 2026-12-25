package io.github.sentyee.despensa.receipts.api;

import io.github.sentyee.despensa.inventory.domain.Unit;
import java.math.BigDecimal;
import java.util.UUID;

public record ReceiptLineResponse(
    UUID id,
    int lineNo,
    String rawText,
    String parsedName,
    BigDecimal quantity,
    Unit unit,
    BigDecimal unitPrice,
    BigDecimal totalPrice,
    UUID matchedProductId) {}
