package io.github.sentyee.despensa.receipts.service.parser;

import io.github.sentyee.despensa.inventory.domain.Unit;
import java.math.BigDecimal;

/** Línea de producto detectada por un parser. unitPrice es opcional si el ticket no lo imprime. */
public record ParsedReceiptLine(
    String rawText,
    String parsedName,
    BigDecimal quantity,
    Unit unit,
    BigDecimal unitPrice,
    BigDecimal totalPrice) {}
