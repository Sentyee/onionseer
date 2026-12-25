package io.github.sentyee.despensa.nutrition.api;

import io.github.sentyee.despensa.common.security.CurrentUser;
import io.github.sentyee.despensa.nutrition.service.NutritionBalanceService;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Equilibrio semanal de la dieta del hogar (cualquier miembro; hogar ajeno 404). */
@RestController
@RequestMapping("/api/v1/households/{householdId}/nutrition")
public class NutritionBalanceController {

  private final NutritionBalanceService balanceService;
  private final CurrentUser currentUser;

  public NutritionBalanceController(
      NutritionBalanceService balanceService, CurrentUser currentUser) {
    this.balanceService = balanceService;
    this.currentUser = currentUser;
  }

  @GetMapping("/balance")
  public NutritionBalanceResponse balance(
      @PathVariable UUID householdId, @RequestParam(required = false) String weekStart) {
    return balanceService.getBalance(householdId, currentUser.id(), weekStart);
  }
}
