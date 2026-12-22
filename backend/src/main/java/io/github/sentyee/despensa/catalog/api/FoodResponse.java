package io.github.sentyee.despensa.catalog.api;

import java.time.Instant;
import java.util.UUID;

/** Alimento del catálogo global tal y como lo recibe la app. */
public record FoodResponse(
    UUID id,
    String nameEs,
    String nameEn,
    String foodGroup,
    String defaultUnit,
    Instant createdAt,
    Instant updatedAt) {}
