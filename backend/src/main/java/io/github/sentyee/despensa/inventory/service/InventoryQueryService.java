package io.github.sentyee.despensa.inventory.service;

import io.github.sentyee.despensa.inventory.domain.ItemKind;
import io.github.sentyee.despensa.inventory.domain.Product;
import io.github.sentyee.despensa.inventory.domain.Unit;
import io.github.sentyee.despensa.inventory.repository.InventoryItemRepository;
import io.github.sentyee.despensa.inventory.repository.ProductRepository;
import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Consultas de solo lectura del inventario para otros módulos (en especial shopping). El módulo
 * shopping no accede a los repositorios de inventory: pide aquí los productos y el stock.
 *
 * <p>El stock de un producto suma únicamente lotes activos ({@code deleted_at IS NULL}) de tipo
 * INGREDIENT cuya unidad sea exactamente la unidad por defecto del producto, en todas las
 * ubicaciones. No hay conversiones entre unidades.
 */
@Service
public class InventoryQueryService {

  private final ProductRepository productRepository;
  private final InventoryItemRepository itemRepository;

  public InventoryQueryService(
      ProductRepository productRepository, InventoryItemRepository itemRepository) {
    this.productRepository = productRepository;
    this.itemRepository = itemRepository;
  }

  @Transactional(readOnly = true)
  public List<InventoryProductView> listActivePriorityProducts(UUID householdId) {
    return productRepository.findActivePriorityByHouseholdId(householdId).stream()
        .map(this::toView)
        .toList();
  }

  @Transactional(readOnly = true)
  public Optional<InventoryProductView> findActiveProduct(UUID householdId, UUID productId) {
    return productRepository
        .findByIdAndHouseholdIdAndDeletedAtIsNull(productId, householdId)
        .map(this::toView);
  }

  /**
   * Incluye productos borrados lógicamente: sirve para validar manuales que quedan como snapshot.
   */
  @Transactional(readOnly = true)
  public Optional<InventoryProductView> findProduct(UUID householdId, UUID productId) {
    return productRepository.findByIdAndHouseholdId(productId, householdId).map(this::toView);
  }

  @Transactional(readOnly = true)
  public BigDecimal stock(UUID householdId, UUID productId, Unit unit) {
    BigDecimal sum =
        itemRepository.sumActiveQuantity(householdId, productId, ItemKind.INGREDIENT, unit);
    return sum == null ? BigDecimal.ZERO : sum;
  }

  private InventoryProductView toView(Product product) {
    return new InventoryProductView(
        product.getId(),
        product.getName(),
        product.getDefaultUnit(),
        product.isPriority(),
        product.getMinQuantity());
  }
}
