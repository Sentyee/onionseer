package io.github.sentyee.despensa.catalog.service;

import io.github.sentyee.despensa.catalog.repository.FoodCatalogRepository;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Punto de entrada del módulo catalog para otros módulos. Por ahora solo expone si un alimento
 * existe; los listados y las reglas llegarán en la Fase 3. Así inventory no toca el repositorio de
 * catalog directamente (regla de dependencia entre módulos).
 */
@Service
public class CatalogService {

  private final FoodCatalogRepository foodCatalogRepository;

  public CatalogService(FoodCatalogRepository foodCatalogRepository) {
    this.foodCatalogRepository = foodCatalogRepository;
  }

  @Transactional(readOnly = true)
  public boolean existsFood(UUID foodId) {
    return foodCatalogRepository.existsById(foodId);
  }
}
