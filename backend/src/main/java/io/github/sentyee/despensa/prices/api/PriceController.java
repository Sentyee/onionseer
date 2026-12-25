package io.github.sentyee.despensa.prices.api;

import io.github.sentyee.despensa.common.security.CurrentUser;
import io.github.sentyee.despensa.prices.service.PriceInsightsService;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Consultas de historial, comparador y gasto mensual de precios del propio hogar (cualquier
 * miembro; hogar, producto o recurso ajeno 404).
 */
@RestController
@RequestMapping("/api/v1/households/{householdId}/prices")
public class PriceController {

  private final PriceInsightsService priceInsightsService;
  private final CurrentUser currentUser;

  public PriceController(PriceInsightsService priceInsightsService, CurrentUser currentUser) {
    this.priceInsightsService = priceInsightsService;
    this.currentUser = currentUser;
  }

  @GetMapping("/products/{productId}/history")
  public PriceHistoryResponse history(
      @PathVariable UUID householdId,
      @PathVariable UUID productId,
      @RequestParam(required = false) String from,
      @RequestParam(required = false) String to) {
    return priceInsightsService.getHistory(householdId, currentUser.id(), productId, from, to);
  }

  @GetMapping("/products/{productId}/comparison")
  public PriceComparisonResponse comparison(
      @PathVariable UUID householdId,
      @PathVariable UUID productId,
      @RequestParam(required = false) String from,
      @RequestParam(required = false) String to) {
    return priceInsightsService.getComparison(householdId, currentUser.id(), productId, from, to);
  }

  @GetMapping("/spending")
  public MonthlySpendingResponse spending(
      @PathVariable UUID householdId, @RequestParam(required = false) String month) {
    return priceInsightsService.getSpending(householdId, currentUser.id(), month);
  }
}
