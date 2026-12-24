package io.github.sentyee.despensa.nutrition.api;

import io.github.sentyee.despensa.nutrition.service.NutritionService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Configuración nutricional global de solo lectura (requiere sesión, no depende del hogar). */
@RestController
@RequestMapping("/api/v1/nutrition")
public class NutritionController {

  private final NutritionService nutritionService;

  public NutritionController(NutritionService nutritionService) {
    this.nutritionService = nutritionService;
  }

  @GetMapping("/targets")
  public NutritionTargetsResponse targets() {
    return nutritionService.getTargets();
  }
}
