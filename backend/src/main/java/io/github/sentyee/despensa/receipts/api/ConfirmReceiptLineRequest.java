package io.github.sentyee.despensa.receipts.api;

import io.github.sentyee.despensa.inventory.domain.Unit;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.UUID;

/** Línea definitiva al confirmar: importe para la observación de precio y producto/lote. */
public record ConfirmReceiptLineRequest(
    UUID id,
    String rawText,
    @NotBlank @Size(max = 200) String parsedName,
    @NotNull @DecimalMin(value = "0", inclusive = false) @Digits(integer = 9, fraction = 3)
        BigDecimal quantity,
    @NotNull Unit unit,
    @DecimalMin(value = "0") @Digits(integer = 8, fraction = 2) BigDecimal unitPrice,
    @NotNull @DecimalMin(value = "0", inclusive = false) @Digits(integer = 8, fraction = 2)
        BigDecimal totalPrice,
    @NotNull @Valid ReceiptProductRequest product,
    @NotNull @Valid ReceiptLotRequest lot) {}
