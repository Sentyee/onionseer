package io.github.sentyee.despensa.receipts.api;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Confirmación del ticket revisado: crea lotes, productos nuevos si hace falta y observaciones. */
public record ConfirmReceiptRequest(
    UUID storeId,
    @Size(max = 120) String storeName,
    @NotNull LocalDate purchasedAt,
    @NotNull @DecimalMin(value = "0", inclusive = false) @Digits(integer = 8, fraction = 2)
        BigDecimal total,
    @NotEmpty List<@Valid ConfirmReceiptLineRequest> lines) {}
