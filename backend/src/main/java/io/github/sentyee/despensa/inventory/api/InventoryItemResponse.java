package io.github.sentyee.despensa.inventory.api;

import io.github.sentyee.despensa.inventory.domain.ExpirySource;
import io.github.sentyee.despensa.inventory.domain.ItemKind;
import io.github.sentyee.despensa.inventory.domain.ItemState;
import io.github.sentyee.despensa.inventory.domain.Location;
import io.github.sentyee.despensa.inventory.domain.Unit;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

public record InventoryItemResponse(
    UUID id,
    UUID productId,
    ItemKind kind,
    BigDecimal quantity,
    Unit unit,
    Location location,
    ItemState state,
    LocalDate purchasedOn,
    LocalDate printedExpiry,
    Instant locationSince,
    LocalDate expiresOn,
    ExpirySource expirySource,
    Instant openedAt,
    Instant thawedAt,
    String recipeRef,
    Integer portions,
    Instant createdAt,
    Instant updatedAt,
    Instant deletedAt) {}
