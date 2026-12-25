package io.github.sentyee.despensa.inventory.service;

import io.github.sentyee.despensa.catalog.domain.FoodGroups;
import io.github.sentyee.despensa.catalog.service.CatalogService;
import io.github.sentyee.despensa.inventory.domain.Product;
import io.github.sentyee.despensa.inventory.repository.ProductRepository;
import io.github.sentyee.despensa.prices.domain.PriceGroups;
import io.github.sentyee.despensa.prices.domain.PriceProductData;
import io.github.sentyee.despensa.prices.service.PriceProductPort;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Implementación del puerto de productos de precios dentro de inventory. Incluye productos borrados
 * lógicamente porque el historial puede referenciar productos ya eliminados; el grupo se resuelve
 * con el catálogo (alimento concreto) y con el respaldo {@code products.food_group}.
 */
@Service
@Transactional(readOnly = true)
public class InventoryPriceProductAdapter implements PriceProductPort {

  private final ProductRepository productRepository;
  private final CatalogService catalogService;

  public InventoryPriceProductAdapter(
      ProductRepository productRepository, CatalogService catalogService) {
    this.productRepository = productRepository;
    this.catalogService = catalogService;
  }

  @Override
  public Map<UUID, PriceProductData> loadProducts(UUID householdId, Collection<UUID> productIds) {
    if (productIds == null || productIds.isEmpty()) {
      return Map.of();
    }
    List<Product> products = productRepository.findByHouseholdIdAndIdIn(householdId, productIds);
    Set<UUID> catalogFoodIds = new HashSet<>();
    for (Product product : products) {
      if (product.getCatalogFoodId() != null) {
        catalogFoodIds.add(product.getCatalogFoodId());
      }
    }
    Map<UUID, String> catalogGroups = catalogService.findFoodGroups(catalogFoodIds);
    Map<UUID, PriceProductData> result = new HashMap<>();
    for (Product product : products) {
      result.put(
          product.getId(),
          new PriceProductData(product.getName(), resolveGroup(product, catalogGroups)));
    }
    return Map.copyOf(result);
  }

  private static String resolveGroup(Product product, Map<UUID, String> catalogGroups) {
    if (product.getCatalogFoodId() != null) {
      String catalogGroup = catalogGroups.get(product.getCatalogFoodId());
      if (FoodGroups.isValid(catalogGroup)) {
        return catalogGroup;
      }
    }
    return FoodGroups.isValid(product.getFoodGroup())
        ? product.getFoodGroup()
        : PriceGroups.SIN_CLASIFICAR;
  }
}
