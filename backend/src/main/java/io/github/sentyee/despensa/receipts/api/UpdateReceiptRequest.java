package io.github.sentyee.despensa.receipts.api;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * Correcciones del borrador. Solo se aplican los campos presentes; si {@code lines} no es null se
 * reemplazan todas las líneas del ticket (las que falten se eliminan).
 */
public record UpdateReceiptRequest(
    UUID storeId,
    @Size(max = 120) String storeName,
    LocalDate purchasedAt,
    @DecimalMin(value = "0", inclusive = false) @Digits(integer = 8, fraction = 2) BigDecimal total,
    List<@Valid ReceiptLineInput> lines) {}
