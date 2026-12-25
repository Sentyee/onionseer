package io.github.sentyee.despensa.receipts.api;

import com.fasterxml.jackson.annotation.JsonProperty;
import io.github.sentyee.despensa.inventory.domain.Unit;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.UUID;

/** Producto nuevo que se crea durante la confirmación; mismo formato que la compra de la lista. */
public record ReceiptNewProductRequest(
    @NotNull UUID id,
    UUID catalogFoodId,
    @NotBlank @Size(max = 120) String name,
    @Size(max = 64) String barcode,
    String foodGroup,
    @NotNull Unit defaultUnit,
    @JsonProperty("isPriority") boolean isPriority,
    @DecimalMin(value = "0", inclusive = false) @Digits(integer = 9, fraction = 3)
        BigDecimal minQuantity) {}
