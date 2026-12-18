package io.github.sentyee.despensa.inventory.api;

import io.github.sentyee.despensa.inventory.domain.Location;
import io.github.sentyee.despensa.inventory.domain.MovementType;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record InventoryMovementResponse(
    UUID id,
    UUID itemId,
    UUID userId,
    MovementType type,
    BigDecimal quantityDelta,
    Location fromLocation,
    Location toLocation,
    String reason,
    Instant createdAt) {}
