package io.github.sentyee.despensa.inventory.api;

import com.fasterxml.jackson.annotation.JsonProperty;
import io.github.sentyee.despensa.inventory.domain.Unit;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public record ProductResponse(
    UUID id,
    UUID catalogFoodId,
    String name,
    String barcode,
    String foodGroup,
    Unit defaultUnit,
    @JsonProperty("isPriority") boolean isPriority,
    BigDecimal minQuantity,
    Instant createdAt,
    Instant updatedAt,
    Instant deletedAt) {}
