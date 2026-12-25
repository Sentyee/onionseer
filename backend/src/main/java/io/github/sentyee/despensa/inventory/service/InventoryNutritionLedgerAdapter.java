package io.github.sentyee.despensa.inventory.service;

import io.github.sentyee.despensa.catalog.service.CatalogService;
import io.github.sentyee.despensa.inventory.domain.InventoryItem;
import io.github.sentyee.despensa.inventory.domain.InventoryMovement;
import io.github.sentyee.despensa.inventory.domain.MovementType;
import io.github.sentyee.despensa.inventory.domain.Product;
import io.github.sentyee.despensa.inventory.repository.InventoryItemRepository;
import io.github.sentyee.despensa.inventory.repository.InventoryMovementRepository;
import io.github.sentyee.despensa.inventory.repository.ProductRepository;
import io.github.sentyee.despensa.nutrition.domain.NutritionItemData;
import io.github.sentyee.despensa.nutrition.domain.NutritionLedgerData;
import io.github.sentyee.despensa.nutrition.domain.NutritionMovementData;
import io.github.sentyee.despensa.nutrition.domain.NutritionProductData;
import io.github.sentyee.despensa.nutrition.domain.NutritionStockData;
import io.github.sentyee.despensa.nutrition.service.NutritionLedgerPort;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Implementación del puerto de datos de nutrición dentro de inventory. Incluye ítems y productos
 * borrados lógicamente porque un consumo histórico puede referenciar un lote ya agotado o un
 * producto eliminado después; el grupo se resuelve con el catálogo vía {@link CatalogService}.
 */
@Service
@Transactional(readOnly = true)
public class InventoryNutritionLedgerAdapter implements NutritionLedgerPort {

  private final InventoryMovementRepository movementRepository;
  private final InventoryItemRepository itemRepository;
  private final ProductRepository productRepository;
  private final CatalogService catalogService;

  public InventoryNutritionLedgerAdapter(
      InventoryMovementRepository movementRepository,
      InventoryItemRepository itemRepository,
      ProductRepository productRepository,
      CatalogService catalogService) {
    this.movementRepository = movementRepository;
    this.itemRepository = itemRepository;
    this.productRepository = productRepository;
    this.catalogService = catalogService;
  }

  @Override
  public NutritionLedgerData load(UUID householdId, Instant fromInclusive, Instant toExclusive) {
    List<InventoryMovement> weekConsumes =
        movementRepository.findByHouseholdAndTypeInRange(
            householdId, MovementType.CONSUME, fromInclusive, toExclusive);
    if (weekConsumes.isEmpty()) {
      return NutritionLedgerData.empty();
    }

    Set<UUID> itemIds =
        weekConsumes.stream()
            .map(InventoryMovement::getItemId)
            .filter(Objects::nonNull)
            .collect(Collectors.toSet());
    List<InventoryMovement> itemMovements =
        itemIds.isEmpty()
            ? List.of()
            : movementRepository.findByHouseholdAndItemIds(householdId, itemIds);
    List<InventoryItem> items =
        itemIds.isEmpty()
            ? List.of()
            : itemRepository.findByHouseholdIdAndIdIn(householdId, itemIds);
    Set<UUID> productIds =
        items.stream()
            .map(InventoryItem::getProductId)
            .filter(Objects::nonNull)
            .collect(Collectors.toSet());
    List<Product> products =
        productIds.isEmpty()
            ? List.of()
            : productRepository.findByHouseholdIdAndIdIn(householdId, productIds);
    Set<UUID> catalogFoodIds =
        products.stream()
            .map(Product::getCatalogFoodId)
            .filter(Objects::nonNull)
            .collect(Collectors.toSet());
    Map<UUID, String> catalogFoodGroups = catalogService.findFoodGroups(catalogFoodIds);

    Map<UUID, NutritionItemData> itemsById = new HashMap<>();
    for (InventoryItem item : items) {
      itemsById.put(
          item.getId(),
          new NutritionItemData(
              item.getId(),
              item.getHouseholdId(),
              item.getProductId(),
              item.getKind(),
              item.getUnit(),
              item.getPortions()));
    }
    Map<UUID, NutritionProductData> productsById = new HashMap<>();
    for (Product product : products) {
      productsById.put(
          product.getId(),
          new NutritionProductData(
              product.getId(),
              product.getHouseholdId(),
              product.getCatalogFoodId(),
              product.getFoodGroup()));
    }

    return new NutritionLedgerData(
        weekConsumes.stream().map(this::toMovementData).toList(),
        itemMovements.stream().map(this::toMovementData).toList(),
        Map.copyOf(itemsById),
        Map.copyOf(productsById),
        Map.copyOf(catalogFoodGroups));
  }

  @Override
  public NutritionStockData loadActiveStock(UUID householdId) {
    List<InventoryItem> activeItems =
        itemRepository.findByHouseholdIdAndDeletedAtIsNull(householdId).stream()
            .filter(item -> item.getQuantity() != null && item.getQuantity().signum() > 0)
            .toList();
    if (activeItems.isEmpty()) {
      return NutritionStockData.empty();
    }
    Set<UUID> productIds =
        activeItems.stream()
            .map(InventoryItem::getProductId)
            .filter(Objects::nonNull)
            .collect(Collectors.toSet());
    List<Product> products =
        productIds.isEmpty()
            ? List.of()
            : productRepository.findByHouseholdIdAndIdIn(householdId, productIds);
    Set<UUID> catalogFoodIds =
        products.stream()
            .map(Product::getCatalogFoodId)
            .filter(Objects::nonNull)
            .collect(Collectors.toSet());
    Map<UUID, String> catalogFoodGroups = catalogService.findFoodGroups(catalogFoodIds);

    Map<UUID, NutritionItemData> itemsById = new HashMap<>();
    for (InventoryItem item : activeItems) {
      itemsById.put(
          item.getId(),
          new NutritionItemData(
              item.getId(),
              item.getHouseholdId(),
              item.getProductId(),
              item.getKind(),
              item.getUnit(),
              item.getPortions()));
    }
    Map<UUID, NutritionProductData> productsById = new HashMap<>();
    for (Product product : products) {
      productsById.put(
          product.getId(),
          new NutritionProductData(
              product.getId(),
              product.getHouseholdId(),
              product.getCatalogFoodId(),
              product.getFoodGroup()));
    }
    return new NutritionStockData(
        List.copyOf(itemsById.values()), Map.copyOf(productsById), Map.copyOf(catalogFoodGroups));
  }

  private NutritionMovementData toMovementData(InventoryMovement movement) {
    return new NutritionMovementData(
        movement.getId(),
        movement.getHouseholdId(),
        movement.getItemId(),
        movement.getType(),
        movement.getQuantityDelta(),
        movement.getCreatedAt());
  }
}
