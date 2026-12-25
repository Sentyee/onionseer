package io.github.sentyee.despensa.inventory.service;

import io.github.sentyee.despensa.common.domain.InvalidInventoryDataException;
import io.github.sentyee.despensa.common.domain.ResourceNotFoundException;
import io.github.sentyee.despensa.inventory.api.ProductResponse;
import io.github.sentyee.despensa.inventory.api.UpsertItemRequest;
import io.github.sentyee.despensa.inventory.api.UpsertProductRequest;
import io.github.sentyee.despensa.inventory.domain.ItemKind;
import io.github.sentyee.despensa.inventory.domain.ItemState;
import io.github.sentyee.despensa.receipts.service.ReceiptInventoryPort;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * Adaptador de inventario para el puerto de receipts. Reutiliza los servicios de productos y lotes
 * (nunca repositorios ajenos) y mantiene las reglas de validación de inventario.
 */
@Component
public class ReceiptInventoryAdapter implements ReceiptInventoryPort {

  private final InventoryQueryService inventoryQueries;
  private final ProductService productService;
  private final InventoryItemService itemService;

  public ReceiptInventoryAdapter(
      InventoryQueryService inventoryQueries,
      ProductService productService,
      InventoryItemService itemService) {
    this.inventoryQueries = inventoryQueries;
    this.productService = productService;
    this.itemService = itemService;
  }

  @Override
  public ProductInfo requireActiveProduct(UUID householdId, UUID productId) {
    if (productId == null) {
      throw new InvalidInventoryDataException();
    }
    InventoryProductView product =
        inventoryQueries
            .findActiveProduct(householdId, productId)
            .orElseThrow(ResourceNotFoundException::new);
    return new ProductInfo(product.id(), product.defaultUnit());
  }

  @Override
  public ProductInfo ensureProduct(UUID householdId, UUID actorId, NewProductCommand command) {
    ProductResponse product =
        productService.createOrUpdateFromReceipt(
            householdId,
            actorId,
            command.id(),
            new UpsertProductRequest(
                command.catalogFoodId(),
                command.name(),
                command.barcode(),
                command.foodGroup(),
                command.defaultUnit(),
                command.priority(),
                command.minQuantity()));
    return new ProductInfo(product.id(), product.defaultUnit());
  }

  @Override
  public void ensurePurchasedLot(UUID householdId, UUID actorId, PurchasedLotCommand command) {
    itemService.ensureReceiptItem(
        householdId,
        actorId,
        command.itemId(),
        command.movementId(),
        new UpsertItemRequest(
            command.productId(),
            ItemKind.INGREDIENT,
            command.quantity(),
            command.unit(),
            command.location(),
            ItemState.SEALED,
            command.purchasedOn(),
            command.printedExpiry(),
            command.expiresOn(),
            command.expirySource(),
            null,
            null,
            null,
            null));
  }
}
