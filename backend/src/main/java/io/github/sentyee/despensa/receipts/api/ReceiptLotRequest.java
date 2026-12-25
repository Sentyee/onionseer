package io.github.sentyee.despensa.receipts.api;

import io.github.sentyee.despensa.inventory.domain.ExpirySource;
import io.github.sentyee.despensa.inventory.domain.ItemState;
import io.github.sentyee.despensa.inventory.domain.Location;
import io.github.sentyee.despensa.inventory.domain.Unit;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

/**
 * Lote que se crea/verifica al confirmar. Su unidad debe ser la unidad por defecto del producto y
 * su estado debe ser SEALED; la caducidad la calcula el cliente.
 */
public record ReceiptLotRequest(
    @NotNull UUID id,
    @NotNull Location location,
    @NotNull ItemState state,
    @NotNull LocalDate purchasedOn,
    LocalDate printedExpiry,
    LocalDate expiresOn,
    ExpirySource expirySource,
    @NotNull @DecimalMin(value = "0", inclusive = false) @Digits(integer = 9, fraction = 3)
        BigDecimal quantity,
    @NotNull Unit unit,
    @NotNull UUID movementId) {}
