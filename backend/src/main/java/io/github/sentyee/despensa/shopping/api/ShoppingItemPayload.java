package io.github.sentyee.despensa.shopping.api;

import io.github.sentyee.despensa.inventory.domain.Unit;
import io.github.sentyee.despensa.shopping.domain.ShoppingSource;
import io.github.sentyee.despensa.shopping.domain.ShoppingStatus;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.UUID;

/**
 * Payload de un shopping_item en /sync/push. El servidor acepta el ítem tal como lo calculó el
 * cliente (incluidos los AUTO_PRIORITY) y no lo regenera; solo fija updated_at y la auditoría con
 * el usuario autenticado. Un duplicado pendiente del mismo producto se rechaza por el índice único.
 */
public record ShoppingItemPayload(
    UUID productId,
    @NotBlank @Size(max = 120) String name,
    @NotNull @DecimalMin(value = "0", inclusive = false) @Digits(integer = 9, fraction = 3)
        BigDecimal quantity,
    @NotNull Unit unit,
    @NotNull ShoppingSource source,
    @NotNull ShoppingStatus status) {}
