package io.github.sentyee.despensa.shopping.api;

import io.github.sentyee.despensa.inventory.domain.Unit;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.UUID;

/**
 * Alta o edición manual de un ítem de la lista. El PUT siempre deja el ítem como MANUAL (si era un
 * automático pendiente, editarlo lo convierte en manual para que el recálculo no pise el cambio).
 * Si trae productId su unidad debe coincidir con la unidad por defecto del producto.
 */
public record UpsertShoppingItemRequest(
    UUID productId,
    @NotBlank @Size(max = 120) String name,
    @NotNull @DecimalMin(value = "0", inclusive = false) @Digits(integer = 9, fraction = 3)
        BigDecimal quantity,
    @NotNull Unit unit) {}
