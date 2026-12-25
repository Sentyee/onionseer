package io.github.sentyee.despensa.receipts.service;

import io.github.sentyee.despensa.inventory.domain.ExpirySource;
import io.github.sentyee.despensa.inventory.domain.Location;
import io.github.sentyee.despensa.inventory.domain.Unit;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

/**
 * Puerto que receipts usa para crear/verificar productos y lotes en inventory con los UUID del
 * cliente. La implementación vive en inventory; receipts nunca toca sus repositorios.
 */
public interface ReceiptInventoryPort {

  ProductInfo requireActiveProduct(UUID householdId, UUID productId);

  ProductInfo ensureProduct(UUID householdId, UUID actorId, NewProductCommand command);

  void ensurePurchasedLot(UUID householdId, UUID actorId, PurchasedLotCommand command);

  record ProductInfo(UUID id, Unit defaultUnit) {}

  record NewProductCommand(
      UUID id,
      UUID catalogFoodId,
      String name,
      String barcode,
      String foodGroup,
      Unit defaultUnit,
      boolean priority,
      BigDecimal minQuantity) {}

  record PurchasedLotCommand(
      UUID itemId,
      UUID movementId,
      UUID productId,
      BigDecimal quantity,
      Unit unit,
      Location location,
      LocalDate purchasedOn,
      LocalDate printedExpiry,
      LocalDate expiresOn,
      ExpirySource expirySource) {}
}
