package io.github.sentyee.despensa.shopping.api;

import io.github.sentyee.despensa.inventory.domain.Unit;
import io.github.sentyee.despensa.shopping.domain.ShoppingSource;
import io.github.sentyee.despensa.shopping.domain.ShoppingStatus;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record ShoppingItemResponse(
    UUID id,
    UUID productId,
    String name,
    BigDecimal quantity,
    Unit unit,
    ShoppingSource source,
    ShoppingStatus status,
    UUID addedBy,
    UUID boughtBy,
    Instant boughtAt,
    Instant createdAt,
    Instant updatedAt,
    Instant deletedAt) {}
