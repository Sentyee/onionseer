package io.github.sentyee.despensa.inventory.service;

import io.github.sentyee.despensa.catalog.domain.FoodGroups;
import io.github.sentyee.despensa.catalog.service.CatalogService;
import io.github.sentyee.despensa.common.api.PagedResponse;
import io.github.sentyee.despensa.common.domain.InvalidInventoryDataException;
import io.github.sentyee.despensa.common.domain.ProductHasActiveItemsException;
import io.github.sentyee.despensa.common.domain.ResourceNotFoundException;
import io.github.sentyee.despensa.common.service.DatabaseClock;
import io.github.sentyee.despensa.households.service.HouseholdAccess;
import io.github.sentyee.despensa.inventory.api.ProductResponse;
import io.github.sentyee.despensa.inventory.api.UpsertProductRequest;
import io.github.sentyee.despensa.inventory.domain.Product;
import io.github.sentyee.despensa.inventory.mapper.InventoryMapper;
import io.github.sentyee.despensa.inventory.repository.InventoryItemRepository;
import io.github.sentyee.despensa.inventory.repository.ProductRepository;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.Objects;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Casos de uso de productos del hogar. Toda operación pasa por {@link HouseholdAccess}: un no
 * miembro recibe 404 aunque el recurso exista. Los PUT son upserts idempotentes con el UUID que
 * genera el cliente; en la API REST un recurso de otro hogar o ya borrado responde 404 y nunca se
 * resucita. La sincronización tiene métodos propios: revive lo borrado (última escritura gana) y no
 * genera movimientos.
 *
 * <p>Todas las mutaciones bloquean la fila del hogar antes de pedir la hora al reloj de base de
 * datos. Esa serialización por hogar garantiza que el orden de {@code updated_at} coincida con el
 * orden de commit que usa el cursor de {@code /sync/pull}.
 */
@Service
@Transactional
public class ProductService {

  private final ProductRepository productRepository;
  private final InventoryItemRepository itemRepository;
  private final HouseholdAccess access;
  private final CatalogService catalogService;
  private final InventoryMapper mapper;
  private final DatabaseClock clock;
  private final ShoppingRecalculationPort recalculationPort;

  public ProductService(
      ProductRepository productRepository,
      InventoryItemRepository itemRepository,
      HouseholdAccess access,
      CatalogService catalogService,
      InventoryMapper mapper,
      DatabaseClock clock,
      ShoppingRecalculationPort recalculationPort) {
    this.productRepository = productRepository;
    this.itemRepository = itemRepository;
    this.access = access;
    this.catalogService = catalogService;
    this.mapper = mapper;
    this.clock = clock;
    this.recalculationPort = recalculationPort;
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
    access.lockAsMember(householdId, userId);
    Instant now = clock.now();
    ProductResponse response = applyUpsert(householdId, userId, productId, request, now);
    recalculationPort.recalculate(householdId, userId, now);
    return response;
  }

  /**
   * Crea un producto nuevo desde la compra de un ítem de la lista. No recalcula: el caso de uso de
   * compra recalcula al final, cuando el ítem ya está marcado BOUGHT y el lote ingresado.
   */
  public ProductResponse createFromShopping(
      UUID householdId, UUID userId, UUID productId, UpsertProductRequest request) {
    access.lockAsMember(householdId, userId);
    Instant now = clock.now();
    String foodGroup = validateRequest(request);
    Product existing = productRepository.findById(productId).orElse(null);
    if (existing != null) {
      if (!existing.getHouseholdId().equals(householdId)) {
        throw new ResourceNotFoundException();
      }
      throw new InvalidInventoryDataException();
    }
    Product product =
        new Product(
            productId,
            householdId,
            request.catalogFoodId(),
            request.name().trim(),
            normalize(request.barcode()),
            foodGroup,
            request.defaultUnit(),
            request.isPriority(),
            request.minQuantity(),
            userId,
            now);
    productRepository.save(product);
    return mapper.toProductResponse(product);
  }

  /**
   * Crea o actualiza un producto con el UUID del cliente durante la confirmación de un ticket.
   * Idempotente: si el producto ya llegó antes por sync o por otro reintento, reutiliza la fila del
   * mismo hogar (y la revive si estaba borrada lógicamente) sin duplicar.
   */
  public ProductResponse createOrUpdateFromReceipt(
      UUID householdId, UUID userId, UUID productId, UpsertProductRequest request) {
    access.lockAsMember(householdId, userId);
    Instant now = clock.now();
    String foodGroup = validateRequest(request);
    String name = request.name().trim();
    String barcode = normalize(request.barcode());

    Product existing = productRepository.findById(productId).orElse(null);
    if (existing != null) {
      if (!existing.getHouseholdId().equals(householdId)) {
        throw new ResourceNotFoundException();
      }
      boolean deleted = existing.getDeletedAt() != null;
      if (!deleted && sameDetails(existing, request, name, barcode, foodGroup)) {
        return mapper.toProductResponse(existing);
      }
      if (deleted) {
        existing.restore(userId, now);
      }
      existing.update(
          request.catalogFoodId(),
          name,
          barcode,
          foodGroup,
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
            foodGroup,
            request.defaultUnit(),
            request.isPriority(),
            request.minQuantity(),
            userId,
            now);
    productRepository.save(product);
    return mapper.toProductResponse(product);
  }

  /**
   * Upsert de sincronización: no resucita desde la API REST, pero sí desde {@code /sync/push}. Un
   * reintento idéntico no toca {@code updated_at} (idempotencia real).
   */
  public void syncUpsert(
      UUID householdId, UUID userId, UUID productId, UpsertProductRequest request) {
    access.lockAsMember(householdId, userId);
    Instant now = clock.now();
    String foodGroup = validateRequest(request);

    String name = request.name().trim();
    String barcode = normalize(request.barcode());
    Product existing = productRepository.findById(productId).orElse(null);
    if (existing != null) {
      if (!existing.getHouseholdId().equals(householdId)) {
        throw new ResourceNotFoundException();
      }
      boolean deleted = existing.getDeletedAt() != null;
      if (!deleted && sameDetails(existing, request, name, barcode, foodGroup)) {
        return;
      }
      if (deleted) {
        existing.restore(userId, now);
      }
      existing.update(
          request.catalogFoodId(),
          name,
          barcode,
          foodGroup,
          request.defaultUnit(),
          request.isPriority(),
          request.minQuantity(),
          userId,
          now);
      return;
    }

    productRepository.save(
        new Product(
            productId,
            householdId,
            request.catalogFoodId(),
            name,
            barcode,
            foodGroup,
            request.defaultUnit(),
            request.isPriority(),
            request.minQuantity(),
            userId,
            now));
  }

  /** Borrado lógico desde sincronización. Ya borrado o inexistente es idempotente. */
  public void syncDelete(UUID householdId, UUID userId, UUID productId) {
    access.lockAsMember(householdId, userId);
    Instant now = clock.now();
    Product product = productRepository.findById(productId).orElse(null);
    if (product == null || !product.getHouseholdId().equals(householdId)) {
      throw new ResourceNotFoundException();
    }
    if (product.getDeletedAt() != null) {
      return;
    }
    if (itemRepository.countByHouseholdIdAndProductIdAndDeletedAtIsNull(householdId, productId)
        > 0) {
      throw new ProductHasActiveItemsException();
    }
    product.softDelete(userId, now);
    // En sync push no se regeneran automáticos de otros productos; solo se cancelan los
    // pendientes de este producto. Los manuales quedan como snapshot.
    recalculationPort.cancelPendingAutomaticItems(householdId, productId, userId, now);
  }

  private ProductResponse applyUpsert(
      UUID householdId, UUID userId, UUID productId, UpsertProductRequest request, Instant now) {
    String foodGroup = validateRequest(request);

    String name = request.name().trim();
    String barcode = normalize(request.barcode());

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
          foodGroup,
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
            foodGroup,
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
    access.lockAsMember(householdId, userId);
    Instant now = clock.now();
    Product product =
        productRepository
            .findActiveForUpdate(productId, householdId)
            .orElseThrow(ResourceNotFoundException::new);
    if (itemRepository.countByHouseholdIdAndProductIdAndDeletedAtIsNull(householdId, productId)
        > 0) {
      throw new ProductHasActiveItemsException();
    }
    product.softDelete(userId, now);
    recalculationPort.recalculate(householdId, userId, now);
  }

  /**
   * Valida la petición y devuelve el grupo que se guarda: si hay alimento del catálogo, el grupo se
   * deriva de él (y un grupo explícito distinto es inválido); si no, se usa el grupo opcional
   * enviado por el cliente.
   */
  private String validateRequest(UpsertProductRequest request) {
    if (request.isPriority() && request.minQuantity() == null) {
      throw new InvalidInventoryDataException();
    }
    BigDecimal minQuantity = request.minQuantity();
    if (minQuantity != null && minQuantity.compareTo(BigDecimal.ZERO) <= 0) {
      throw new InvalidInventoryDataException();
    }
    if (request.name().trim().isEmpty()) {
      throw new InvalidInventoryDataException();
    }
    if (request.foodGroup() != null && !FoodGroups.isValid(request.foodGroup())) {
      throw new InvalidInventoryDataException();
    }
    if (request.catalogFoodId() != null) {
      String catalogGroup =
          catalogService
              .findFoodGroup(request.catalogFoodId())
              .orElseThrow(InvalidInventoryDataException::new);
      if (request.foodGroup() != null && !request.foodGroup().equals(catalogGroup)) {
        throw new InvalidInventoryDataException();
      }
      return catalogGroup;
    }
    return request.foodGroup();
  }

  private boolean sameDetails(
      Product product,
      UpsertProductRequest request,
      String name,
      String barcode,
      String foodGroup) {
    return Objects.equals(product.getCatalogFoodId(), request.catalogFoodId())
        && product.getName().equals(name)
        && Objects.equals(product.getBarcode(), barcode)
        && Objects.equals(product.getFoodGroup(), foodGroup)
        && product.getDefaultUnit() == request.defaultUnit()
        && product.isPriority() == request.isPriority()
        && (Objects.equals(product.getMinQuantity(), request.minQuantity())
            || (product.getMinQuantity() != null
                && request.minQuantity() != null
                && product.getMinQuantity().compareTo(request.minQuantity()) == 0));
  }

  private String normalize(String value) {
    if (value == null) {
      return null;
    }
    String trimmed = value.trim();
    return trimmed.isEmpty() ? null : trimmed;
  }
}
