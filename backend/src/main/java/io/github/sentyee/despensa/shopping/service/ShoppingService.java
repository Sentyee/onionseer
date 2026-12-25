package io.github.sentyee.despensa.shopping.service;

import io.github.sentyee.despensa.common.api.PagedResponse;
import io.github.sentyee.despensa.common.domain.InvalidShoppingDataException;
import io.github.sentyee.despensa.common.domain.ResourceNotFoundException;
import io.github.sentyee.despensa.common.domain.ShoppingItemDuplicateException;
import io.github.sentyee.despensa.common.domain.ShoppingItemImmutableException;
import io.github.sentyee.despensa.common.service.DatabaseClock;
import io.github.sentyee.despensa.households.service.HouseholdAccess;
import io.github.sentyee.despensa.inventory.api.ProductResponse;
import io.github.sentyee.despensa.inventory.api.UpsertItemRequest;
import io.github.sentyee.despensa.inventory.api.UpsertProductRequest;
import io.github.sentyee.despensa.inventory.domain.ItemKind;
import io.github.sentyee.despensa.inventory.domain.ItemState;
import io.github.sentyee.despensa.inventory.domain.Unit;
import io.github.sentyee.despensa.inventory.service.InventoryItemService;
import io.github.sentyee.despensa.inventory.service.InventoryProductView;
import io.github.sentyee.despensa.inventory.service.InventoryQueryService;
import io.github.sentyee.despensa.inventory.service.ProductService;
import io.github.sentyee.despensa.inventory.service.ShoppingRecalculationPort;
import io.github.sentyee.despensa.shopping.api.BuyShoppingItemRequest;
import io.github.sentyee.despensa.shopping.api.NewProductRequest;
import io.github.sentyee.despensa.shopping.api.ShoppingItemPayload;
import io.github.sentyee.despensa.shopping.api.ShoppingItemResponse;
import io.github.sentyee.despensa.shopping.api.UpsertShoppingItemRequest;
import io.github.sentyee.despensa.shopping.domain.ShoppingItem;
import io.github.sentyee.despensa.shopping.domain.ShoppingSource;
import io.github.sentyee.despensa.shopping.domain.ShoppingStatus;
import io.github.sentyee.despensa.shopping.mapper.ShoppingMapper;
import io.github.sentyee.despensa.shopping.repository.ShoppingItemRepository;
import java.math.BigDecimal;
import java.text.Normalizer;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.UUID;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Casos de uso de la lista de la compra. Toda mutación bloquea la fila del hogar antes de pedir la
 * hora al reloj de base de datos, igual que inventario: así el orden de updated_at coincide con el
 * de commit que usa el cursor de sincronización.
 *
 * <p>El recálculo automático se dispara desde inventario/producto (puerto {@link
 * ShoppingRecalculationPort}), desde {@code buy} y desde {@code refresh}; los PUT/DELETE manuales y
 * el push de sync no recalculan. En sync push el servidor acepta el ítem tal como lo calculó el
 * cliente y solo pone updated_at/auditoría.
 */
@Service
@Transactional
public class ShoppingService {

  private final ShoppingItemRepository shoppingRepository;
  private final ShoppingMapper mapper;
  private final HouseholdAccess access;
  private final DatabaseClock clock;
  private final InventoryQueryService inventoryQueries;
  private final ProductService productService;
  private final InventoryItemService itemService;
  private final ShoppingRecalculationPort recalculationPort;

  public ShoppingService(
      ShoppingItemRepository shoppingRepository,
      ShoppingMapper mapper,
      HouseholdAccess access,
      DatabaseClock clock,
      InventoryQueryService inventoryQueries,
      ProductService productService,
      InventoryItemService itemService,
      ShoppingRecalculationPort recalculationPort) {
    this.shoppingRepository = shoppingRepository;
    this.mapper = mapper;
    this.access = access;
    this.clock = clock;
    this.inventoryQueries = inventoryQueries;
    this.productService = productService;
    this.itemService = itemService;
    this.recalculationPort = recalculationPort;
  }

  @Transactional(readOnly = true)
  public PagedResponse<ShoppingItemResponse> list(
      UUID householdId, UUID userId, ShoppingStatus status, Pageable pageable) {
    access.requireMember(householdId, userId);
    ShoppingStatus effective = status == null ? ShoppingStatus.PENDING : status;
    return PagedResponse.of(
        shoppingRepository
            .findByHouseholdIdAndStatusAndDeletedAtIsNull(householdId, effective, pageable)
            .map(mapper::toResponse));
  }

  /** Alta/edición manual (PUT idempotente). Editar un AUTO_PRIORITY lo convierte en MANUAL. */
  public ShoppingItemResponse upsertManual(
      UUID householdId, UUID userId, UUID itemId, UpsertShoppingItemRequest request) {
    access.lockAsMember(householdId, userId);
    Instant now = clock.now();
    String name = normalizeName(request.name());
    validateQuantity(request.quantity());
    if (request.unit() == null) {
      throw new InvalidShoppingDataException();
    }

    InventoryProductView product = null;
    if (request.productId() != null) {
      product =
          inventoryQueries
              .findActiveProduct(householdId, request.productId())
              .orElseThrow(ResourceNotFoundException::new);
      if (request.unit() != product.defaultUnit()) {
        throw new InvalidShoppingDataException();
      }
    }

    ShoppingItem existing = shoppingRepository.findById(itemId).orElse(null);
    if (existing != null) {
      if (!existing.getHouseholdId().equals(householdId) || existing.getDeletedAt() != null) {
        throw new ResourceNotFoundException();
      }
      if (existing.getStatus() == ShoppingStatus.BOUGHT) {
        throw new ShoppingItemImmutableException();
      }
    }
    if (request.productId() != null
        && shoppingRepository.existsByHouseholdIdAndProductIdAndStatusAndDeletedAtIsNullAndIdNot(
            householdId, request.productId(), ShoppingStatus.PENDING, itemId)) {
      throw new ShoppingItemDuplicateException();
    }
    if (existing != null
        && existing.getSource() == ShoppingSource.DIET_SUGGESTION
        && existsPendingWithNormalizedName(householdId, itemId, name)) {
      throw new ShoppingItemDuplicateException();
    }

    if (existing == null) {
      ShoppingItem item =
          new ShoppingItem(
              itemId,
              householdId,
              request.productId(),
              name,
              request.quantity(),
              request.unit(),
              ShoppingSource.MANUAL,
              ShoppingStatus.PENDING,
              userId,
              now);
      shoppingRepository.save(item);
      return mapper.toResponse(item);
    }

    boolean same =
        existing.getSource() == ShoppingSource.MANUAL
            && Objects.equals(existing.getProductId(), request.productId())
            && existing.getName().equals(name)
            && existing.getQuantity().compareTo(request.quantity()) == 0
            && existing.getUnit() == request.unit();
    if (same) {
      return mapper.toResponse(existing);
    }
    existing.replaceDetails(
        request.productId(),
        name,
        request.quantity(),
        request.unit(),
        ShoppingSource.MANUAL,
        ShoppingStatus.PENDING,
        userId,
        now);
    return mapper.toResponse(existing);
  }

  /** Borrado lógico de un ítem pendiente. No recalcula: el automático no se recrea en el acto. */
  public void delete(UUID householdId, UUID userId, UUID itemId) {
    access.lockAsMember(householdId, userId);
    Instant now = clock.now();
    ShoppingItem item =
        shoppingRepository
            .findByIdAndHouseholdIdAndDeletedAtIsNull(itemId, householdId)
            .orElseThrow(ResourceNotFoundException::new);
    if (item.getStatus() == ShoppingStatus.BOUGHT) {
      throw new ShoppingItemImmutableException();
    }
    item.softDelete(userId, now);
  }

  /**
   * Compra un ítem pendiente en una única transacción: crea el producto si hace falta, ingresa un
   * lote INGREDIENT con su movimiento ADD, marca el ítem BOUGHT y recalcula los automáticos (si
   * tras ingresar la cantidad real el producto sigue por debajo del mínimo, aparece un nuevo
   * AUTO_PRIORITY por el resto).
   */
  public ShoppingItemResponse buy(
      UUID householdId, UUID userId, UUID itemId, BuyShoppingItemRequest request) {
    access.lockAsMember(householdId, userId);
    ShoppingItem item = shoppingRepository.findById(itemId).orElse(null);
    if (item == null || !item.getHouseholdId().equals(householdId) || item.getDeletedAt() != null) {
      throw new ResourceNotFoundException();
    }
    if (item.getStatus() == ShoppingStatus.BOUGHT) {
      throw new ShoppingItemImmutableException();
    }
    validateQuantity(request.quantity());
    if (request.itemId() == null || request.location() == null) {
      throw new InvalidShoppingDataException();
    }

    UUID productId;
    Unit unit;
    if (item.getProductId() != null) {
      if (request.productId() != null || request.newProduct() != null) {
        throw new InvalidShoppingDataException();
      }
      InventoryProductView product =
          inventoryQueries
              .findActiveProduct(householdId, item.getProductId())
              .orElseThrow(ResourceNotFoundException::new);
      productId = product.id();
      unit = product.defaultUnit();
    } else {
      boolean hasExistingProduct = request.productId() != null;
      boolean hasNewProduct = request.newProduct() != null;
      if (hasExistingProduct == hasNewProduct) {
        throw new InvalidShoppingDataException();
      }
      if (hasExistingProduct) {
        InventoryProductView product =
            inventoryQueries
                .findActiveProduct(householdId, request.productId())
                .orElseThrow(ResourceNotFoundException::new);
        productId = product.id();
        unit = product.defaultUnit();
      } else {
        NewProductRequest productRequest = request.newProduct();
        if (productRequest.id() == null) {
          throw new InvalidShoppingDataException();
        }
        ProductResponse created =
            productService.createFromShopping(
                householdId,
                userId,
                productRequest.id(),
                new UpsertProductRequest(
                    productRequest.catalogFoodId(),
                    productRequest.name(),
                    productRequest.barcode(),
                    productRequest.foodGroup(),
                    productRequest.defaultUnit(),
                    productRequest.isPriority(),
                    productRequest.minQuantity()));
        productId = created.id();
        unit = created.defaultUnit();
      }
    }

    itemService.createPurchasedItem(
        householdId,
        userId,
        request.itemId(),
        new UpsertItemRequest(
            productId,
            ItemKind.INGREDIENT,
            request.quantity(),
            unit,
            request.location(),
            ItemState.SEALED,
            request.purchasedOn(),
            request.printedExpiry(),
            request.expiresOn(),
            request.expirySource(),
            null,
            null,
            null,
            null));
    Instant now = clock.now();
    item.markBought(productId, unit, userId, now);
    recalculationPort.recalculate(householdId, userId, now);
    return mapper.toResponse(item);
  }

  /** Fuerza el recálculo de todos los automáticos del hogar. Idempotente sin cambios reales. */
  public void refresh(UUID householdId, UUID userId) {
    access.lockAsMember(householdId, userId);
    Instant now = clock.now();
    recalculationPort.recalculate(householdId, userId, now);
  }

  /**
   * Upsert desde /sync/push. Acepta el ítem calculado por el cliente sin regenerar automáticos; el
   * servidor fija updated_at y la auditoría (addedBy/updatedBy/boughtBy actuales). Rechaza editar
   * un BOUGHT y un segundo PENDING del mismo producto.
   */
  public void syncUpsert(UUID householdId, UUID userId, UUID itemId, ShoppingItemPayload payload) {
    access.lockAsMember(householdId, userId);
    Instant now = clock.now();
    String name = normalizeName(payload.name());
    validateQuantity(payload.quantity());
    if (payload.unit() == null || payload.source() == null || payload.status() == null) {
      throw new InvalidShoppingDataException();
    }

    ShoppingItem existing = shoppingRepository.findById(itemId).orElse(null);
    if (existing != null && !existing.getHouseholdId().equals(householdId)) {
      throw new ResourceNotFoundException();
    }
    boolean same =
        existing != null && existing.getDeletedAt() == null && sameDetails(existing, payload, name);
    if (same) {
      return;
    }
    if (existing != null && existing.getStatus() == ShoppingStatus.BOUGHT) {
      throw new ShoppingItemImmutableException();
    }
    if (payload.source() == ShoppingSource.AUTO_PRIORITY && payload.productId() == null) {
      throw new InvalidShoppingDataException();
    }

    if (payload.productId() != null) {
      boolean allowDeletedSnapshot =
          payload.source() != ShoppingSource.AUTO_PRIORITY
              && existing != null
              && payload.productId().equals(existing.getProductId());
      InventoryProductView product =
          (allowDeletedSnapshot
                  ? inventoryQueries.findProduct(householdId, payload.productId())
                  : inventoryQueries.findActiveProduct(householdId, payload.productId()))
              .orElseThrow(ResourceNotFoundException::new);
      if (payload.unit() != product.defaultUnit()) {
        throw new InvalidShoppingDataException();
      }
    }

    if (payload.status() == ShoppingStatus.PENDING
        && payload.productId() != null
        && shoppingRepository.existsByHouseholdIdAndProductIdAndStatusAndDeletedAtIsNullAndIdNot(
            householdId, payload.productId(), ShoppingStatus.PENDING, itemId)) {
      throw new ShoppingItemDuplicateException();
    }
    if (payload.status() == ShoppingStatus.PENDING
        && payload.source() == ShoppingSource.DIET_SUGGESTION
        && existsPendingWithNormalizedName(householdId, itemId, name)) {
      throw new ShoppingItemDuplicateException();
    }

    if (existing == null) {
      shoppingRepository.save(
          new ShoppingItem(
              itemId,
              householdId,
              payload.productId(),
              name,
              payload.quantity(),
              payload.unit(),
              payload.source(),
              payload.status(),
              userId,
              now));
      return;
    }
    if (existing.getDeletedAt() != null) {
      existing.restore(userId, now);
    }
    // Editar una sugerencia de dieta la convierte en manual (igual que en REST y en la app).
    ShoppingSource effectiveSource =
        existing.getSource() == ShoppingSource.DIET_SUGGESTION
                && payload.source() == ShoppingSource.DIET_SUGGESTION
            ? ShoppingSource.MANUAL
            : payload.source();
    existing.replaceDetails(
        payload.productId(),
        name,
        payload.quantity(),
        payload.unit(),
        effectiveSource,
        payload.status(),
        userId,
        now);
  }

  /** Borrado lógico desde /sync/push. Ya borrado es idempotente; un BOUGHT es inmutable. */
  public void syncDelete(UUID householdId, UUID userId, UUID itemId) {
    access.lockAsMember(householdId, userId);
    Instant now = clock.now();
    ShoppingItem item = shoppingRepository.findById(itemId).orElse(null);
    if (item == null || !item.getHouseholdId().equals(householdId)) {
      throw new ResourceNotFoundException();
    }
    if (item.getDeletedAt() != null) {
      return;
    }
    if (item.getStatus() == ShoppingStatus.BOUGHT) {
      throw new ShoppingItemImmutableException();
    }
    item.softDelete(userId, now);
  }

  @Transactional(readOnly = true)
  public List<ShoppingItem> listForSync(UUID householdId, Instant sinceTimestamp) {
    return sinceTimestamp == null
        ? shoppingRepository.findByHouseholdId(householdId)
        : shoppingRepository.findByHouseholdIdAndUpdatedAtGreaterThanEqual(
            householdId, sinceTimestamp);
  }

  private boolean sameDetails(ShoppingItem existing, ShoppingItemPayload payload, String name) {
    return Objects.equals(existing.getProductId(), payload.productId())
        && existing.getName().equals(name)
        && existing.getQuantity().compareTo(payload.quantity()) == 0
        && existing.getUnit() == payload.unit()
        && existing.getSource() == payload.source()
        && existing.getStatus() == payload.status();
  }

  private String normalizeName(String value) {
    if (value == null) {
      throw new InvalidShoppingDataException();
    }
    String trimmed = value.trim();
    if (trimmed.isEmpty() || trimmed.length() > 120) {
      throw new InvalidShoppingDataException();
    }
    return trimmed;
  }

  private void validateQuantity(BigDecimal quantity) {
    if (quantity == null || quantity.compareTo(BigDecimal.ZERO) <= 0) {
      throw new InvalidShoppingDataException();
    }
  }

  /**
   * Evita otro pendiente del mismo hogar con el nombre normalizado (sin acentos, en minúsculas y
   * con espacios colapsados). Se usa al editar sugerencias de dieta y en su push de sync.
   */
  private boolean existsPendingWithNormalizedName(UUID householdId, UUID exceptId, String name) {
    String normalized = normalizeNameForComparison(name);
    return shoppingRepository
        .findByHouseholdIdAndStatusAndDeletedAtIsNull(householdId, ShoppingStatus.PENDING)
        .stream()
        .anyMatch(
            item ->
                !item.getId().equals(exceptId)
                    && normalizeNameForComparison(item.getName()).equals(normalized));
  }

  private static String normalizeNameForComparison(String value) {
    if (value == null) {
      return "";
    }
    String decomposed = Normalizer.normalize(value.trim(), Normalizer.Form.NFD);
    return decomposed.replaceAll("\\p{M}+", "").toLowerCase(Locale.ROOT).replaceAll("\\s+", " ");
  }
}
