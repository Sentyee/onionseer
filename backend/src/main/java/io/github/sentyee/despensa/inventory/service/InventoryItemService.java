package io.github.sentyee.despensa.inventory.service;

import io.github.sentyee.despensa.common.api.PagedResponse;
import io.github.sentyee.despensa.common.domain.InsufficientQuantityException;
import io.github.sentyee.despensa.common.domain.InvalidInventoryDataException;
import io.github.sentyee.despensa.common.domain.InvalidStateTransitionException;
import io.github.sentyee.despensa.common.domain.ResourceNotFoundException;
import io.github.sentyee.despensa.households.service.HouseholdAccess;
import io.github.sentyee.despensa.inventory.api.ExpiryUpdateRequest;
import io.github.sentyee.despensa.inventory.api.InventoryItemResponse;
import io.github.sentyee.despensa.inventory.api.InventoryMovementResponse;
import io.github.sentyee.despensa.inventory.api.MoveItemRequest;
import io.github.sentyee.despensa.inventory.api.UpsertItemRequest;
import io.github.sentyee.despensa.inventory.domain.ExpirySource;
import io.github.sentyee.despensa.inventory.domain.InventoryItem;
import io.github.sentyee.despensa.inventory.domain.InventoryMovement;
import io.github.sentyee.despensa.inventory.domain.ItemKind;
import io.github.sentyee.despensa.inventory.domain.ItemState;
import io.github.sentyee.despensa.inventory.domain.Location;
import io.github.sentyee.despensa.inventory.domain.MovementType;
import io.github.sentyee.despensa.inventory.domain.Product;
import io.github.sentyee.despensa.inventory.mapper.InventoryMapper;
import io.github.sentyee.despensa.inventory.repository.InventoryItemRepository;
import io.github.sentyee.despensa.inventory.repository.InventoryMovementRepository;
import io.github.sentyee.despensa.inventory.repository.ProductRepository;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;
import jakarta.persistence.criteria.Subquery;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.UUID;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Casos de uso de lotes y sus acciones. Cada acción bloquea la fila del lote (PESSIMISTIC_WRITE)
 * para que dos peticiones simultáneas no puedan consumir más de lo que hay, y añade un movimiento
 * al historial. La caducidad la calcula el cliente: el servidor solo valida que la fecha recibida
 * sea razonable y nunca aplica reglas de vida útil.
 */
@Service
@Transactional
public class InventoryItemService {

  private static final LocalDate MIN_REASONABLE_DATE = LocalDate.of(2000, 1, 1);
  private static final int MAX_FUTURE_YEARS = 50;

  private final InventoryItemRepository itemRepository;
  private final ProductRepository productRepository;
  private final InventoryMovementRepository movementRepository;
  private final HouseholdAccess access;
  private final InventoryMapper mapper;

  public InventoryItemService(
      InventoryItemRepository itemRepository,
      ProductRepository productRepository,
      InventoryMovementRepository movementRepository,
      HouseholdAccess access,
      InventoryMapper mapper) {
    this.itemRepository = itemRepository;
    this.productRepository = productRepository;
    this.movementRepository = movementRepository;
    this.access = access;
    this.mapper = mapper;
  }

  @Transactional(readOnly = true)
  public PagedResponse<InventoryItemResponse> list(
      UUID householdId,
      UUID userId,
      Location location,
      ItemState state,
      ItemKind kind,
      LocalDate expiringBefore,
      String q,
      Pageable pageable) {
    access.requireMember(householdId, userId);
    String query = normalize(q);
    String pattern = query == null ? null : "%" + query.toLowerCase(Locale.ROOT) + "%";
    Specification<InventoryItem> spec =
        (root, criteriaQuery, cb) -> {
          List<Predicate> predicates = new ArrayList<>();
          predicates.add(cb.equal(root.get("householdId"), householdId));
          predicates.add(cb.isNull(root.get("deletedAt")));
          if (location != null) {
            predicates.add(cb.equal(root.get("location"), location));
          }
          if (state != null) {
            predicates.add(cb.equal(root.get("state"), state));
          }
          if (kind != null) {
            predicates.add(cb.equal(root.get("kind"), kind));
          }
          if (expiringBefore != null) {
            predicates.add(cb.lessThanOrEqualTo(root.get("expiresOn"), expiringBefore));
          }
          if (pattern != null) {
            // q busca en el nombre del producto o en la referencia de receta del plato preparado.
            Subquery<UUID> matchingProducts = criteriaQuery.subquery(UUID.class);
            Root<Product> product = matchingProducts.from(Product.class);
            matchingProducts
                .select(product.get("id"))
                .where(cb.like(cb.lower(product.get("name")), pattern));
            Predicate byProduct = root.get("productId").in(matchingProducts);
            Predicate byRecipe = cb.like(cb.lower(root.get("recipeRef")), pattern);
            predicates.add(cb.or(byProduct, byRecipe));
          }
          return cb.and(predicates.toArray(new Predicate[0]));
        };
    return PagedResponse.of(itemRepository.findAll(spec, pageable).map(mapper::toItemResponse));
  }

  /**
   * Upsert idempotente. Al crear genera un movimiento ADD; al editar solo genera ADJUST si algo
   * cambió de verdad, de modo que un reintento idéntico tras un corte de red no ensucia el
   * historial. Si cambia la ubicación, location_since se actualiza al instante actual.
   */
  public InventoryItemResponse upsert(
      UUID householdId, UUID userId, UUID itemId, UpsertItemRequest request) {
    access.requireMember(householdId, userId);
    validateItemRequest(householdId, request);
    String recipeRef = normalize(request.recipeRef());
    Instant now = Instant.now();

    InventoryItem existing = itemRepository.findById(itemId).orElse(null);
    if (existing != null) {
      if (!existing.getHouseholdId().equals(householdId) || existing.getDeletedAt() != null) {
        throw new ResourceNotFoundException();
      }
      existing = loadActiveForUpdate(itemId, householdId);
    }

    if (existing == null) {
      InventoryItem item =
          new InventoryItem(
              itemId,
              householdId,
              request.productId(),
              request.kind(),
              request.quantity(),
              request.unit(),
              request.location(),
              request.state(),
              request.purchasedOn(),
              request.printedExpiry(),
              request.expiresOn(),
              request.expirySource(),
              recipeRef,
              request.portions(),
              userId,
              now);
      itemRepository.save(item);
      recordMovement(
          householdId,
          itemId,
          userId,
          MovementType.ADD,
          request.quantity(),
          null,
          request.location(),
          null,
          now);
      return mapper.toItemResponse(item);
    }

    if (sameDetails(existing, request, recipeRef)) {
      return mapper.toItemResponse(existing);
    }

    Location oldLocation = existing.getLocation();
    BigDecimal oldQuantity = existing.getQuantity();
    boolean locationChanged = oldLocation != request.location();
    Instant locationSince = locationChanged ? now : existing.getLocationSince();

    existing.replaceDetails(
        request.productId(),
        request.kind(),
        request.quantity(),
        request.unit(),
        request.location(),
        request.state(),
        request.purchasedOn(),
        request.printedExpiry(),
        request.expiresOn(),
        request.expirySource(),
        recipeRef,
        request.portions(),
        locationSince,
        userId,
        now);
    recordMovement(
        householdId,
        itemId,
        userId,
        MovementType.ADJUST,
        request.quantity().subtract(oldQuantity),
        locationChanged ? oldLocation : null,
        locationChanged ? request.location() : null,
        null,
        now);
    return mapper.toItemResponse(existing);
  }

  public void delete(UUID householdId, UUID userId, UUID itemId) {
    access.requireMember(householdId, userId);
    InventoryItem item = loadActiveForUpdate(itemId, householdId);
    item.softDelete(userId, Instant.now());
  }

  public InventoryItemResponse move(
      UUID householdId, UUID userId, UUID itemId, MoveItemRequest request) {
    access.requireMember(householdId, userId);
    InventoryItem item = loadActiveForUpdate(itemId, householdId);
    if (item.getLocation() == request.toLocation()) {
      throw new InvalidStateTransitionException();
    }
    validateExpiry(request.expiresOn(), request.expirySource(), item.getPurchasedOn());
    Instant now = Instant.now();
    Location from = item.getLocation();
    item.moveTo(request.toLocation(), userId, now);
    if (request.expiresOn() != null) {
      item.changeExpiry(request.expiresOn(), request.expirySource(), userId, now);
    }
    recordMovement(
        householdId,
        itemId,
        userId,
        MovementType.MOVE,
        null,
        from,
        request.toLocation(),
        null,
        now);
    return mapper.toItemResponse(item);
  }

  public InventoryItemResponse open(
      UUID householdId, UUID userId, UUID itemId, ExpiryUpdateRequest request) {
    access.requireMember(householdId, userId);
    InventoryItem item = loadActiveForUpdate(itemId, householdId);
    if (item.getState() != ItemState.SEALED) {
      throw new InvalidStateTransitionException();
    }
    LocalDate expiresOn = request == null ? null : request.expiresOn();
    ExpirySource expirySource = request == null ? null : request.expirySource();
    validateExpiry(expiresOn, expirySource, item.getPurchasedOn());
    Instant now = Instant.now();
    item.changeState(ItemState.OPENED, userId, now);
    if (expiresOn != null) {
      item.changeExpiry(expiresOn, expirySource, userId, now);
    }
    recordMovement(householdId, itemId, userId, MovementType.OPEN, null, null, null, null, now);
    return mapper.toItemResponse(item);
  }

  /**
   * Descongelar solo tiene sentido si el lote está en el congelador y no está ya descongelado. La
   * ubicación no se toca: si el cliente quiere pasarlo a la nevera, llama después a move.
   */
  public InventoryItemResponse thaw(
      UUID householdId, UUID userId, UUID itemId, ExpiryUpdateRequest request) {
    access.requireMember(householdId, userId);
    InventoryItem item = loadActiveForUpdate(itemId, householdId);
    if (item.getLocation() != Location.FREEZER || item.getState() == ItemState.THAWED) {
      throw new InvalidStateTransitionException();
    }
    LocalDate expiresOn = request == null ? null : request.expiresOn();
    ExpirySource expirySource = request == null ? null : request.expirySource();
    validateExpiry(expiresOn, expirySource, item.getPurchasedOn());
    Instant now = Instant.now();
    item.changeState(ItemState.THAWED, userId, now);
    if (expiresOn != null) {
      item.changeExpiry(expiresOn, expirySource, userId, now);
    }
    recordMovement(householdId, itemId, userId, MovementType.THAW, null, null, null, null, now);
    return mapper.toItemResponse(item);
  }

  public InventoryItemResponse consume(
      UUID householdId, UUID userId, UUID itemId, BigDecimal quantity) {
    access.requireMember(householdId, userId);
    InventoryItem item = loadActiveForUpdate(itemId, householdId);
    Instant now = Instant.now();
    reduceOrDelete(item, quantity, userId, now);
    recordMovement(
        householdId,
        itemId,
        userId,
        MovementType.CONSUME,
        quantity.negate(),
        null,
        null,
        null,
        now);
    return mapper.toItemResponse(item);
  }

  public InventoryItemResponse discard(
      UUID householdId, UUID userId, UUID itemId, BigDecimal quantity, String reason) {
    access.requireMember(householdId, userId);
    String cleanReason = normalize(reason);
    if (cleanReason == null) {
      throw new InvalidInventoryDataException();
    }
    InventoryItem item = loadActiveForUpdate(itemId, householdId);
    Instant now = Instant.now();
    reduceOrDelete(item, quantity, userId, now);
    recordMovement(
        householdId,
        itemId,
        userId,
        MovementType.DISCARD,
        quantity.negate(),
        null,
        null,
        cleanReason,
        now);
    return mapper.toItemResponse(item);
  }

  @Transactional(readOnly = true)
  public PagedResponse<InventoryMovementResponse> listMovements(
      UUID householdId, UUID userId, UUID itemId, Pageable pageable) {
    access.requireMember(householdId, userId);
    // Se permite consultar el historial de un lote ya borrado lógicamente, pero no de otro hogar.
    itemRepository
        .findByIdAndHouseholdId(itemId, householdId)
        .orElseThrow(ResourceNotFoundException::new);
    return PagedResponse.of(
        movementRepository
            .findByItemIdAndHouseholdId(itemId, householdId, pageable)
            .map(mapper::toMovementResponse));
  }

  private InventoryItem loadActiveForUpdate(UUID itemId, UUID householdId) {
    return itemRepository
        .findActiveForUpdate(itemId, householdId)
        .orElseThrow(ResourceNotFoundException::new);
  }

  /**
   * Reduce la cantidad y, si llega a cero, marca el lote como borrado lógicamente (la fila y su
   * historial se conservan para la sincronización y las estadísticas).
   */
  private void reduceOrDelete(InventoryItem item, BigDecimal amount, UUID userId, Instant now) {
    if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) {
      throw new InvalidInventoryDataException();
    }
    if (amount.compareTo(item.getQuantity()) > 0) {
      throw new InsufficientQuantityException();
    }
    BigDecimal remaining = item.getQuantity().subtract(amount);
    if (remaining.compareTo(BigDecimal.ZERO) <= 0) {
      item.reduceQuantity(BigDecimal.ZERO, userId, now);
      item.softDelete(userId, now);
    } else {
      item.reduceQuantity(remaining, userId, now);
    }
  }

  private void validateItemRequest(UUID householdId, UpsertItemRequest request) {
    if (request.quantity() == null || request.quantity().compareTo(BigDecimal.ZERO) <= 0) {
      throw new InvalidInventoryDataException();
    }
    if (request.kind() == ItemKind.INGREDIENT && request.productId() == null) {
      throw new InvalidInventoryDataException();
    }
    if (request.kind() == ItemKind.PREPARED_DISH && request.productId() != null) {
      throw new InvalidInventoryDataException();
    }
    if (request.productId() != null) {
      // Bloquea el producto para que no se borre a la vez que damos de alta su lote.
      productRepository
          .findActiveForUpdate(request.productId(), householdId)
          .orElseThrow(ResourceNotFoundException::new);
    }
    String recipeRef = normalize(request.recipeRef());
    if (request.kind() == ItemKind.INGREDIENT
        && (recipeRef != null || request.portions() != null)) {
      throw new InvalidInventoryDataException();
    }
    validateExpiry(request.expiresOn(), request.expirySource(), request.purchasedOn());
  }

  /**
   * Valida una caducidad calculada por el cliente. Reglas mínimas de cordura: expires_on y
   * expiry_source van juntos, la fecha no puede ser anterior a la compra ni estar fuera de un rango
   * absurdo. No se comprueba contra reglas de vida útil porque eso es cosa del cliente.
   */
  private void validateExpiry(
      LocalDate expiresOn, ExpirySource expirySource, LocalDate purchasedOn) {
    if ((expiresOn == null) != (expirySource == null)) {
      throw new InvalidInventoryDataException();
    }
    if (expiresOn == null) {
      return;
    }
    if (expiresOn.isBefore(MIN_REASONABLE_DATE)
        || expiresOn.isAfter(LocalDate.now().plusYears(MAX_FUTURE_YEARS))) {
      throw new InvalidInventoryDataException();
    }
    if (purchasedOn != null && expiresOn.isBefore(purchasedOn)) {
      throw new InvalidInventoryDataException();
    }
  }

  private boolean sameDetails(InventoryItem item, UpsertItemRequest request, String recipeRef) {
    return Objects.equals(item.getProductId(), request.productId())
        && item.getKind() == request.kind()
        && item.getQuantity().compareTo(request.quantity()) == 0
        && item.getUnit() == request.unit()
        && item.getLocation() == request.location()
        && item.getState() == request.state()
        && Objects.equals(item.getPurchasedOn(), request.purchasedOn())
        && Objects.equals(item.getPrintedExpiry(), request.printedExpiry())
        && Objects.equals(item.getExpiresOn(), request.expiresOn())
        && item.getExpirySource() == request.expirySource()
        && Objects.equals(item.getRecipeRef(), recipeRef)
        && Objects.equals(item.getPortions(), request.portions());
  }

  private void recordMovement(
      UUID householdId,
      UUID itemId,
      UUID userId,
      MovementType type,
      BigDecimal quantityDelta,
      Location fromLocation,
      Location toLocation,
      String reason,
      Instant now) {
    movementRepository.save(
        new InventoryMovement(
            householdId,
            itemId,
            userId,
            type,
            quantityDelta,
            fromLocation,
            toLocation,
            reason,
            now));
  }

  private String normalize(String value) {
    if (value == null) {
      return null;
    }
    String trimmed = value.trim();
    return trimmed.isEmpty() ? null : trimmed;
  }
}
