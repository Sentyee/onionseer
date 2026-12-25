package io.github.sentyee.despensa.nutrition.domain;

import io.github.sentyee.despensa.inventory.domain.ItemKind;
import io.github.sentyee.despensa.inventory.domain.Unit;
import java.util.UUID;

/** Lote de inventario en la forma mínima que necesita el motor de dieta. */
public record NutritionItemData(
    UUID id, UUID householdId, UUID productId, ItemKind kind, Unit unit, Integer portions) {}
