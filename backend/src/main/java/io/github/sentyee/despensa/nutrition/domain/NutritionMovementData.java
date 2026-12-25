package io.github.sentyee.despensa.nutrition.domain;

import io.github.sentyee.despensa.inventory.domain.MovementType;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/** Movimiento de inventario en la forma mínima que necesita el motor de dieta. */
public record NutritionMovementData(
    UUID id,
    UUID householdId,
    UUID itemId,
    MovementType type,
    BigDecimal quantityDelta,
    Instant createdAt) {}
