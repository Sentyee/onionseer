package io.github.sentyee.despensa.inventory.mapper;

import io.github.sentyee.despensa.inventory.api.InventoryItemResponse;
import io.github.sentyee.despensa.inventory.api.InventoryMovementResponse;
import io.github.sentyee.despensa.inventory.api.ProductResponse;
import io.github.sentyee.despensa.inventory.domain.InventoryItem;
import io.github.sentyee.despensa.inventory.domain.InventoryMovement;
import io.github.sentyee.despensa.inventory.domain.Product;
import org.springframework.stereotype.Component;

/** Traduce las entidades del módulo inventory a los DTO de su API. */
@Component
public class InventoryMapper {

  public ProductResponse toProductResponse(Product product) {
    return new ProductResponse(
        product.getId(),
        product.getCatalogFoodId(),
        product.getName(),
        product.getBarcode(),
        product.getFoodGroup(),
        product.getDefaultUnit(),
        product.isPriority(),
        product.getMinQuantity(),
        product.getCreatedAt(),
        product.getUpdatedAt(),
        product.getDeletedAt());
  }

  public InventoryItemResponse toItemResponse(InventoryItem item) {
    return new InventoryItemResponse(
        item.getId(),
        item.getProductId(),
        item.getKind(),
        item.getQuantity(),
        item.getUnit(),
        item.getLocation(),
        item.getState(),
        item.getPurchasedOn(),
        item.getPrintedExpiry(),
        item.getLocationSince(),
        item.getExpiresOn(),
        item.getExpirySource(),
        item.getOpenedAt(),
        item.getThawedAt(),
        item.getRecipeRef(),
        item.getPortions(),
        item.getCreatedAt(),
        item.getUpdatedAt(),
        item.getDeletedAt());
  }

  public InventoryMovementResponse toMovementResponse(InventoryMovement movement) {
    return new InventoryMovementResponse(
        movement.getId(),
        movement.getItemId(),
        movement.getUserId(),
        movement.getType(),
        movement.getQuantityDelta(),
        movement.getFromLocation(),
        movement.getToLocation(),
        movement.getReason(),
        movement.getCreatedAt());
  }
}
