package io.github.sentyee.despensa.inventory.service;

import io.github.sentyee.despensa.catalog.service.CatalogService;
import io.github.sentyee.despensa.common.api.PagedResponse;
import io.github.sentyee.despensa.common.domain.InvalidInventoryDataException;
import io.github.sentyee.despensa.common.domain.ProductHasActiveItemsException;
import io.github.sentyee.despensa.common.domain.ResourceNotFoundException;
import io.github.sentyee.despensa.households.service.HouseholdAccess;
import io.github.sentyee.despensa.inventory.api.ProductResponse;
import io.github.sentyee.despensa.inventory.api.UpsertProductRequest;
import io.github.sentyee.despensa.inventory.domain.Product;
import io.github.sentyee.despensa.inventory.mapper.InventoryMapper;
import io.github.sentyee.despensa.inventory.repository.InventoryItemRepository;
import io.github.sentyee.despensa.inventory.repository.ProductRepository;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Casos de uso de productos del hogar. Toda operación pasa por {@link HouseholdAccess}: un no
 * miembro recibe 404 aunque el recurso exista. Los PUT son upserts idempotentes con el UUID que
 * genera el cliente; un recurso de otro hogar o ya borrado responde 404 y nunca se resucita.
 */
@Service
@Transactional
public class ProductService {

  private final ProductRepository productRepository;
  private final InventoryItemRepository itemRepository;
  private final HouseholdAccess access;
  private final CatalogService catalogService;
  private final InventoryMapper mapper;

  public ProductService(
      ProductRepository productRepository,
      InventoryItemRepository itemRepository,
      HouseholdAccess access,
      CatalogService catalogService,
      InventoryMapper mapper) {
    this.productRepository = productRepository;
    this.itemRepository = itemRepository;
    this.access = access;
    this.catalogService = catalogService;
    this.mapper = mapper;
  }

  @Transactional(readOnly = true)
  public PagedResponse<ProductResponse> list(
      UUID householdId, UUID userId, String q, Pageable pageable) {
    access.requireMember(householdId, userId);
    String query = normalize(q);
    Page<Product> page =
        query == null
            ? productRepository.findByHouseholdIdAndDeletedAtIsNull(householdId, pageable)
            : productRepository.findByHouseholdIdAndDeletedAtIsNullAndNameContainingIgnoreCase(
                householdId, query, pageable);
    return PagedResponse.of(page.map(mapper::toProductResponse));
  }

  public ProductResponse upsert(
      UUID householdId, UUID userId, UUID productId, UpsertProductRequest request) {
    access.requireMember(householdId, userId);
    validateRequest(request);

    String name = request.name().trim();
    String barcode = normalize(request.barcode());
    Instant now = Instant.now();

    Product existing = productRepository.findById(productId).orElse(null);
    if (existing != null) {
      if (!existing.getHouseholdId().equals(householdId) || existing.getDeletedAt() != null) {
        // Un producto de otro hogar es 404; uno borrado lógicamente no se resucita por un PUT.
        throw new ResourceNotFoundException();
      }
      existing.update(
          request.catalogFoodId(),
          name,
          barcode,
          request.defaultUnit(),
          request.isPriority(),
          request.minQuantity(),
          userId,
          now);
      return mapper.toProductResponse(existing);
    }

    Product product =
        new Product(
            productId,
            householdId,
            request.catalogFoodId(),
            name,
            barcode,
            request.defaultUnit(),
            request.isPriority(),
            request.minQuantity(),
            userId,
            now);
    productRepository.save(product);
    return mapper.toProductResponse(product);
  }

  /**
   * Borrado lógico. Si queda algún lote activo del producto se responde 409: así no aparecen lotes
   * huérfanos ni se pierde de vista comida que sigue existiendo.
   */
  public void delete(UUID householdId, UUID userId, UUID productId) {
    access.requireMember(householdId, userId);
    // El lock serializa el borrado con el alta de lotes (que también bloquea el producto).
    Product product =
        productRepository
            .findActiveForUpdate(productId, householdId)
            .orElseThrow(ResourceNotFoundException::new);
    if (itemRepository.countByHouseholdIdAndProductIdAndDeletedAtIsNull(householdId, productId)
        > 0) {
      throw new ProductHasActiveItemsException();
    }
    product.softDelete(userId, Instant.now());
  }

  private void validateRequest(UpsertProductRequest request) {
    if (request.isPriority() && request.minQuantity() == null) {
      throw new InvalidInventoryDataException();
    }
    BigDecimal minQuantity = request.minQuantity();
    if (minQuantity != null && minQuantity.compareTo(BigDecimal.ZERO) <= 0) {
      throw new InvalidInventoryDataException();
    }
    if (request.catalogFoodId() != null && !catalogService.existsFood(request.catalogFoodId())) {
      throw new InvalidInventoryDataException();
    }
    if (request.name().trim().isEmpty()) {
      throw new InvalidInventoryDataException();
    }
  }

  private String normalize(String value) {
    if (value == null) {
      return null;
    }
    String trimmed = value.trim();
    return trimmed.isEmpty() ? null : trimmed;
  }
}
