package io.github.sentyee.despensa.nutrition.domain;

import io.github.sentyee.despensa.inventory.domain.Unit;
import java.math.BigDecimal;
import java.util.UUID;

/** Sugerencia determinista de compra para cubrir un grupo deficitario o sin stock. */
public record DietSuggestion(
    String group,
    DietSuggestionReason reason,
    UUID foodCatalogId,
    String nameEs,
    String nameEn,
    BigDecimal quantity,
    Unit unit) {}
