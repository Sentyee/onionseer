package io.github.sentyee.despensa.stats.domain;

import java.util.UUID;

/** Metadatos del producto (incluidos los borrados lógicamente) para nombre y grupo. */
public record WasteProductRecord(UUID id, String name, UUID catalogFoodId, String foodGroup) {}
