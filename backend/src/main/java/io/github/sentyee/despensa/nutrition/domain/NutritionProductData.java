package io.github.sentyee.despensa.nutrition.domain;

import java.util.UUID;

/** Producto del hogar en la forma mínima que necesita el motor de dieta. */
public record NutritionProductData(
    UUID id, UUID householdId, UUID catalogFoodId, String foodGroup) {}
