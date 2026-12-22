package io.github.sentyee.despensa.catalog.api;

import io.github.sentyee.despensa.catalog.service.CatalogService;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Catálogo global de alimentos y reglas de vida útil (solo lectura, requiere sesión). */
@RestController
@RequestMapping("/api/v1/catalog")
public class CatalogController {

  private final CatalogService catalogService;

  public CatalogController(CatalogService catalogService) {
    this.catalogService = catalogService;
  }

  @GetMapping("/foods")
  public List<FoodResponse> foods(@RequestParam(required = false) String q) {
    return catalogService.listFoods(q);
  }

  @GetMapping("/shelf-life-rules")
  public List<ShelfLifeRuleResponse> rules(@RequestParam(required = false) String since) {
    return catalogService.listShelfLifeRules(since);
  }
}
