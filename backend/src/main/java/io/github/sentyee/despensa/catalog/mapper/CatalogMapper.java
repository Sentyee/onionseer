package io.github.sentyee.despensa.catalog.mapper;

import io.github.sentyee.despensa.catalog.api.FoodResponse;
import io.github.sentyee.despensa.catalog.api.ShelfLifeRuleResponse;
import io.github.sentyee.despensa.catalog.domain.FoodCatalog;
import io.github.sentyee.despensa.catalog.domain.ShelfLifeRule;
import org.springframework.stereotype.Component;

/** Traduce las entidades de solo lectura del catálogo a los DTO de su API. */
@Component
public class CatalogMapper {

  public FoodResponse toFoodResponse(FoodCatalog food) {
    return new FoodResponse(
        food.getId(),
        food.getNameEs(),
        food.getNameEn(),
        food.getFoodGroup(),
        food.getDefaultUnit(),
        food.getCreatedAt(),
        food.getUpdatedAt());
  }

  public ShelfLifeRuleResponse toRuleResponse(ShelfLifeRule rule) {
    return new ShelfLifeRuleResponse(
        rule.getId(),
        rule.getFoodId(),
        rule.getFoodGroup(),
        rule.getLocation(),
        rule.getState(),
        rule.getDays(),
        rule.getNotesEs(),
        rule.getNotesEn(),
        rule.getCreatedAt(),
        rule.getUpdatedAt());
  }
}
