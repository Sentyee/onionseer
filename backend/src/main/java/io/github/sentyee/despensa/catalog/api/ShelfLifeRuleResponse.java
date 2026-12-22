package io.github.sentyee.despensa.catalog.api;

import java.time.Instant;
import java.util.UUID;

/** Regla de vida útil del catálogo global. */
public record ShelfLifeRuleResponse(
    UUID id,
    UUID foodId,
    String foodGroup,
    String location,
    String state,
    int days,
    String notesEs,
    String notesEn,
    Instant createdAt,
    Instant updatedAt) {}
