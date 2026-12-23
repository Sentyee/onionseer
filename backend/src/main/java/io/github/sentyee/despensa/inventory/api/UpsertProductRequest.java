package io.github.sentyee.despensa.inventory.api;

import com.fasterxml.jackson.annotation.JsonProperty;
import io.github.sentyee.despensa.inventory.domain.Unit;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.UUID;

/**
 * Alta o edición completa de un producto (PUT idempotente). Si {@code isPriority} es true, {@code
 * minQuantity} es obligatorio; esa regla cruzada se valida en el servicio.
 */
public record UpsertProductRequest(
    UUID catalogFoodId,
    @NotBlank @Size(max = 120) String name,
    @Size(max = 64) String barcode,
    String foodGroup,
    @NotNull Unit defaultUnit,
    @JsonProperty("isPriority") boolean isPriority,
    @DecimalMin(value = "0", inclusive = false) @Digits(integer = 9, fraction = 3)
        BigDecimal minQuantity) {}
