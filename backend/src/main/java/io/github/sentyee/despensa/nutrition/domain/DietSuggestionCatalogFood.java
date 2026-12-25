package io.github.sentyee.despensa.nutrition.domain;

import io.github.sentyee.despensa.inventory.domain.Unit;
import java.util.UUID;

/** Alimento candidato del catálogo para una sugerencia de compra. */
public record DietSuggestionCatalogFood(
    UUID id, String nameEs, String nameEn, String foodGroup, Unit defaultUnit) {}
