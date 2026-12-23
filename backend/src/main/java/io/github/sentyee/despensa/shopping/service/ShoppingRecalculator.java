package io.github.sentyee.despensa.shopping.service;

import io.github.sentyee.despensa.inventory.service.InventoryProductView;
import io.github.sentyee.despensa.inventory.service.InventoryQueryService;
import io.github.sentyee.despensa.inventory.service.ShoppingRecalculationPort;
import io.github.sentyee.despensa.shopping.domain.ShoppingItem;
import io.github.sentyee.despensa.shopping.domain.ShoppingSource;
import io.github.sentyee.despensa.shopping.domain.ShoppingStatus;
import io.github.sentyee.despensa.shopping.repository.ShoppingItemRepository;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * Regla de la lista automática de prioritarios. Debe invocarse dentro de una transacción con la
 * fila del hogar ya bloqueada: así el recálculo y la mutación que lo dispara se confirman juntos y
 * el orden de updated_at es coherente con el cursor de sincronización.
 *
 * <p>Debe existir un AUTO_PRIORITY pendiente por producto si y solo si el producto está activo, es
 * prioritario y su stock (suma de lotes activos INGREDIENT de la unidad exacta por defecto, en
 * todas las ubicaciones) es menor que el mínimo. Si ya hay un pendiente no automático del mismo
 * producto, manda el manual y no se crea ni actualiza el automático. Un recálculo sin cambios
 * reales no toca updated_at.
 */
@Service
public class ShoppingRecalculator implements ShoppingRecalculationPort {

  private final ShoppingItemRepository shoppingRepository;
  private final InventoryQueryService inventoryQueries;

  public ShoppingRecalculator(
      ShoppingItemRepository shoppingRepository, InventoryQueryService inventoryQueries) {
    this.shoppingRepository = shoppingRepository;
    this.inventoryQueries = inventoryQueries;
  }

  @Override
  public void recalculate(UUID householdId, UUID actor, Instant now) {
    List<InventoryProductView> priorityProducts =
        inventoryQueries.listActivePriorityProducts(householdId);
    Map<UUID, InventoryProductView> priorityById = new HashMap<>();
    Map<UUID, BigDecimal> stockByProduct = new HashMap<>();
    for (InventoryProductView product : priorityProducts) {
      priorityById.put(product.id(), product);
      if (product.minQuantity() != null) {
        stockByProduct.put(
            product.id(), inventoryQueries.stock(householdId, product.id(), product.defaultUnit()));
      }
    }

    List<ShoppingItem> pendingItems =
        shoppingRepository.findByHouseholdIdAndStatusAndDeletedAtIsNull(
            householdId, ShoppingStatus.PENDING);
    Map<UUID, ShoppingItem> pendingByProduct = new HashMap<>();
    for (ShoppingItem item : pendingItems) {
      if (item.getProductId() != null) {
        pendingByProduct.put(item.getProductId(), item);
      }
    }

    // Cancela los automáticos que ya no proceden (producto borrado/no prioritario o stock
    // suficiente). Los manuales no se tocan: mandan siempre sobre el automático.
    for (ShoppingItem item : pendingItems) {
      if (item.getSource() != ShoppingSource.AUTO_PRIORITY) {
        continue;
      }
      InventoryProductView product =
          item.getProductId() == null ? null : priorityById.get(item.getProductId());
      BigDecimal stock = product == null ? null : stockByProduct.get(product.id());
      boolean stillNeeded =
          product != null
              && product.minQuantity() != null
              && stock != null
              && stock.compareTo(product.minQuantity()) < 0;
      if (!stillNeeded) {
        item.softDelete(actor, now);
        if (item.getProductId() != null) {
          pendingByProduct.remove(item.getProductId(), item);
        }
      }
    }

    // Crea o actualiza los automáticos que faltan.
    for (InventoryProductView product : priorityProducts) {
      if (product.minQuantity() == null) {
        continue;
      }
      BigDecimal stock = stockByProduct.get(product.id());
      if (stock.compareTo(product.minQuantity()) >= 0) {
        continue;
      }
      BigDecimal needed = product.minQuantity().subtract(stock);
      ShoppingItem existing = pendingByProduct.get(product.id());
      if (existing == null) {
        shoppingRepository.save(
            new ShoppingItem(
                UUID.randomUUID(),
                householdId,
                product.id(),
                product.name(),
                needed,
                product.defaultUnit(),
                ShoppingSource.AUTO_PRIORITY,
                ShoppingStatus.PENDING,
                actor,
                now));
        continue;
      }
      if (existing.getSource() != ShoppingSource.AUTO_PRIORITY) {
        continue;
      }
      boolean changed =
          !existing.getName().equals(product.name())
              || existing.getQuantity().compareTo(needed) != 0
              || existing.getUnit() != product.defaultUnit();
      if (changed) {
        existing.updateAutomaticDetails(product.name(), needed, product.defaultUnit(), actor, now);
      }
    }
  }

  @Override
  public void cancelPendingAutomaticItems(
      UUID householdId, UUID productId, UUID actor, Instant now) {
    shoppingRepository
        .findByHouseholdIdAndProductIdAndSourceAndStatusAndDeletedAtIsNull(
            householdId, productId, ShoppingSource.AUTO_PRIORITY, ShoppingStatus.PENDING)
        .forEach(item -> item.softDelete(actor, now));
  }
}
