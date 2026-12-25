package io.github.sentyee.despensa.nutrition.service;

import io.github.sentyee.despensa.catalog.api.FoodResponse;
import io.github.sentyee.despensa.catalog.service.CatalogService;
import io.github.sentyee.despensa.inventory.domain.Unit;
import io.github.sentyee.despensa.nutrition.api.DietSuggestionsResponse;
import io.github.sentyee.despensa.nutrition.api.DietSuggestionsResponse.Suggestion;
import io.github.sentyee.despensa.nutrition.domain.DietSuggestion;
import io.github.sentyee.despensa.nutrition.domain.DietSuggestionCalculator;
import io.github.sentyee.despensa.nutrition.domain.DietSuggestionCatalogFood;
import io.github.sentyee.despensa.nutrition.domain.NutritionBalanceResult;
import io.github.sentyee.despensa.nutrition.domain.NutritionStockData;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Sugerencias de compra para la semana en curso del hogar: reutiliza el equilibrio semanal (solo
 * miembros; hogar ajeno 404), el stock activo mediante el puerto de inventario y el catálogo global
 * vía {@link CatalogService}. No consulta datos externos ni escribe nada.
 */
@Service
@Transactional(readOnly = true)
public class DietSuggestionService {

  private final NutritionBalanceService balanceService;
  private final NutritionLedgerPort ledgerPort;
  private final NutritionService nutritionService;
  private final CatalogService catalogService;

  public DietSuggestionService(
      NutritionBalanceService balanceService,
      NutritionLedgerPort ledgerPort,
      NutritionService nutritionService,
      CatalogService catalogService) {
    this.balanceService = balanceService;
    this.ledgerPort = ledgerPort;
    this.nutritionService = nutritionService;
    this.catalogService = catalogService;
  }

  public DietSuggestionsResponse getSuggestions(UUID householdId, UUID userId) {
    NutritionBalanceResult balance = balanceService.calculate(householdId, userId, null);
    NutritionStockData stock = ledgerPort.loadActiveStock(householdId);
    List<DietSuggestionCatalogFood> foods =
        catalogService.listFoods(null).stream().map(DietSuggestionService::toCatalogFood).toList();
    List<DietSuggestion> suggestions =
        DietSuggestionCalculator.calculate(
            householdId, nutritionService.getGroupTargets(), balance, stock, foods);
    return new DietSuggestionsResponse(
        balance.weekStart(),
        balance.weekEnd(),
        balance.inProgress(),
        balance.elapsedDays(),
        suggestions.stream()
            .map(
                suggestion ->
                    new Suggestion(
                        suggestion.group(),
                        suggestion.reason(),
                        suggestion.foodCatalogId(),
                        suggestion.nameEs(),
                        suggestion.nameEn(),
                        suggestion.quantity(),
                        suggestion.unit()))
            .toList());
  }

  private static DietSuggestionCatalogFood toCatalogFood(FoodResponse food) {
    Unit unit;
    try {
      unit = Unit.valueOf(food.defaultUnit());
    } catch (IllegalArgumentException | NullPointerException ex) {
      unit = null;
    }
    return new DietSuggestionCatalogFood(
        food.id(), food.nameEs(), food.nameEn(), food.foodGroup(), unit);
  }
}
