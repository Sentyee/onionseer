package io.github.sentyee.despensa.inventory.service;

import io.github.sentyee.despensa.catalog.service.CatalogService;
import io.github.sentyee.despensa.inventory.domain.InventoryItem;
import io.github.sentyee.despensa.inventory.domain.InventoryMovement;
import io.github.sentyee.despensa.inventory.domain.MovementType;
import io.github.sentyee.despensa.inventory.domain.Product;
import io.github.sentyee.despensa.inventory.repository.InventoryItemRepository;
import io.github.sentyee.despensa.inventory.repository.InventoryMovementRepository;
import io.github.sentyee.despensa.inventory.repository.ProductRepository;
import io.github.sentyee.despensa.stats.domain.WasteInventoryData;
import io.github.sentyee.despensa.stats.domain.WasteItemRecord;
import io.github.sentyee.despensa.stats.domain.WasteMovementRecord;
import io.github.sentyee.despensa.stats.domain.WasteProductRecord;
import io.github.sentyee.despensa.stats.service.WasteInventoryPort;
import java.time.Instant;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Adaptador del puerto de inventario para estadísticas. Incluye lotes y productos borrados
 * lógicamente para conservar el histórico; los grupos de catálogo se resuelven con {@link
 * CatalogService} sin tocar sus repositorios.
 */
@Service
@Transactional(readOnly = true)
public class InventoryWasteAdapter implements WasteInventoryPort {

  private static final List<MovementType> TRACKED_TYPES =
      List.of(MovementType.CONSUME, MovementType.DISCARD);

  private final InventoryMovementRepository movementRepository;
  private final InventoryItemRepository itemRepository;
  private final ProductRepository productRepository;
  private final CatalogService catalogService;

  public InventoryWasteAdapter(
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
  public WasteInventoryData load(UUID householdId, Instant fromInclusive, Instant toExclusive) {
    List<InventoryMovement> movements =
        movementRepository.findByHouseholdAndTypesInRange(
            householdId, TRACKED_TYPES, fromInclusive, toExclusive);
    if (movements.isEmpty()) {
      return WasteInventoryData.empty();
    }

    Set<UUID> itemIds = new HashSet<>();
    for (InventoryMovement movement : movements) {
      if (movement.getItemId() != null) {
        itemIds.add(movement.getItemId());
      }
    }
    List<InventoryItem> items =
        itemIds.isEmpty()
            ? List.of()
            : itemRepository.findByHouseholdIdAndIdIn(householdId, itemIds);
    Map<UUID, WasteItemRecord> itemRecords = new HashMap<>();
    Set<UUID> productIds = new HashSet<>();
    for (InventoryItem item : items) {
      itemRecords.put(
          item.getId(), new WasteItemRecord(item.getId(), item.getProductId(), item.getUnit()));
      if (item.getProductId() != null) {
        productIds.add(item.getProductId());
      }
    }

    List<Product> products =
        productIds.isEmpty()
            ? List.of()
            : productRepository.findByHouseholdIdAndIdIn(householdId, productIds);
    Map<UUID, WasteProductRecord> productRecords = new HashMap<>();
    Set<UUID> catalogFoodIds = new HashSet<>();
    for (Product product : products) {
      productRecords.put(
          product.getId(),
          new WasteProductRecord(
              product.getId(),
              product.getName(),
              product.getCatalogFoodId(),
              product.getFoodGroup()));
      if (product.getCatalogFoodId() != null) {
        catalogFoodIds.add(product.getCatalogFoodId());
      }
    }
    Map<UUID, String> catalogGroups = catalogService.findFoodGroups(catalogFoodIds);

    List<WasteMovementRecord> movementRecords =
        movements.stream()
            .map(
                movement ->
                    new WasteMovementRecord(
                        movement.getId(),
                        movement.getType(),
                        movement.getQuantityDelta(),
                        movement.getItemId()))
            .toList();

    return new WasteInventoryData(movementRecords, itemRecords, productRecords, catalogGroups);
  }
}
