package io.github.sentyee.despensa.stats.domain;

import io.github.sentyee.despensa.inventory.domain.MovementType;
import java.math.BigDecimal;
import java.util.UUID;

/** Movimiento de inventario reducido a lo necesario para las estadísticas de desperdicio. */
public record WasteMovementRecord(
    UUID id, MovementType type, BigDecimal quantityDelta, UUID itemId) {}
