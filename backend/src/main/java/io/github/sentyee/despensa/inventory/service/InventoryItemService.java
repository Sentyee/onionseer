package io.github.sentyee.despensa.inventory.service;

import io.github.sentyee.despensa.common.api.PagedResponse;
import io.github.sentyee.despensa.common.domain.InsufficientQuantityException;
import io.github.sentyee.despensa.common.domain.InvalidInventoryDataException;
import io.github.sentyee.despensa.common.domain.InvalidStateTransitionException;
import io.github.sentyee.despensa.common.domain.ResourceNotFoundException;
import io.github.sentyee.despensa.common.service.DatabaseClock;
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
 * Casos de uso de lotes y sus acciones. Cada mutación bloquea primero la fila del hogar (para que
 * los timestamps sigan el orden de commit que espera la sincronización) y después la fila del lote
 * cuando hace falta (para que dos peticiones simultáneas no puedan consumir más de lo que hay). Las
 * acciones REST añaden un movimiento al historial; las de sincronización no, porque el movimiento
 * lo genera el cliente. La caducidad la calcula el cliente: el servidor solo valida que la fecha
 * recibida sea razonable y nunca aplica reglas de vida útil.
 */
@Service
@Transactional
public class InventoryItemService {

  private static final LocalDate MIN_REASONABLE_DATE = LocalDate.of(2000, 1, 1);
  private static final Instant MIN_REASONABLE_INSTANT =
      LocalDate.of(2000, 1, 1).atStartOfDay(java.time.ZoneOffset.UTC).toInstant();
  private static final int MAX_FUTURE_YEARS = 50;

  private final InventoryItemRepository itemRepository;
  private final ProductRepository productRepository;
  private final InventoryMovementRepository movementRepository;
  private final HouseholdAccess access;
  private final InventoryMapper mapper;
  private final DatabaseClock clock;
  private final ShoppingRecalculationPort recalculationPort;

  public InventoryItemService(
      InventoryItemRepository itemRepository,
      ProductRepository productRepository,
      InventoryMovementRepository movementRepository,
      HouseholdAccess access,
      InventoryMapper mapper,
      DatabaseClock clock,
      ShoppingRecalculationPort recalculationPort) {
    this.itemRepository = itemRepository;
    this.productRepository = productRepository;
    this.movementRepository = movementRepository;
    this.access = access;
    this.mapper = mapper;
    this.clock = clock;
    this.recalculationPort = recalculationPort;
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
   * Upsert idempotente de la API REST. Al crear genera un movimiento ADD; al editar solo genera
   * ADJUST si algo cambió de verdad, de modo que un reintento idéntico tras un corte de red no
   * ensucia el historial. Si cambia la ubicación, location_since se actualiza al instante actual.
   * Un lote borrado lógicamente no se resucita por esta vía.
   */
  public InventoryItemResponse upsert(
      UUID householdId, UUID userId, UUID itemId, UpsertItemRequest request) {
    access.lockAsMember(householdId, userId);
    Instant now = clock.now();
    InventoryItemResponse response =
        applyUpsert(householdId, userId, itemId, request, now, false, true);
    recalculationPort.recalculate(householdId, userId, now);
    return response;
  }

  /**
   * Alta de un lote desde la compra de la lista. Comparte validaciones con el PUT pero exige que el
   * UUID del lote sea nuevo y no recalcula: el caso de uso de compra recalcula al final, cuando el
   * ítem de la lista ya está marcado BOUGHT.
   */
  public InventoryItemResponse createPurchasedItem(
      UUID householdId, UUID userId, UUID itemId, UpsertItemRequest request) {
    access.lockAsMember(householdId, userId);
    Instant now = clock.now();
    validateItemRequest(householdId, request, now);
    InventoryItem existing = itemRepository.findById(itemId).orElse(null);
    if (existing != null) {
      if (!existing.getHouseholdId().equals(householdId)) {
        throw new ResourceNotFoundException();
      }
      throw new InvalidInventoryDataException();
    }
    String recipeRef = normalize(request.recipeRef());
    InventoryItem item = createItem(householdId, userId, itemId, request, recipeRef, now, true);
    return mapper.toItemResponse(item);
  }

  /**
   * Crea o verifica un lote de ticket con UUID de cliente y un movimiento ADD con UUID explícito.
   * Es idempotente en ambos sentidos: si el lote y/o el movimiento ya llegaron por sync antes de la
   * confirmación, no se duplican; si se confirmó primero, el push posterior encuentra las mismas
   * filas. El lote es siempre INGREDIENTE.
   */
  public InventoryItemResponse ensureReceiptItem(
      UUID householdId, UUID userId, UUID itemId, UUID movementId, UpsertItemRequest request) {
    access.lockAsMember(householdId, userId);
    Instant now = clock.now();
    if (itemId == null || movementId == null) {
      throw new InvalidInventoryDataException();
    }
    validateItemRequest(householdId, request, now);
    String recipeRef = normalize(request.recipeRef());

    InventoryItem existing = itemRepository.findById(itemId).orElse(null);
    InventoryItem item;
    if (existing != null) {
      if (!existing.getHouseholdId().equals(householdId)) {
        throw new ResourceNotFoundException();
      }
      if (existing.getDeletedAt() == null && sameDetails(existing, request, recipeRef)) {
        item = existing;
      } else {
        if (existing.getDeletedAt() != null) {
          existing.restore(userId, now);
        }
        Location oldLocation = existing.getLocation();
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
            request.openedAt(),
            request.thawedAt(),
            recipeRef,
            request.portions(),
            locationSince,
            userId,
            now);
        item = existing;
      }
    } else {
      item = createItem(householdId, userId, itemId, request, recipeRef, now, false);
    }
    ensureAddMovement(
        householdId, itemId, userId, movementId, request.quantity(), request.location(), now);
    recalculationPort.recalculate(householdId, userId, now);
    return mapper.toItemResponse(item);
  }

  private void ensureAddMovement(
      UUID householdId,
      UUID itemId,
      UUID userId,
      UUID movementId,
      BigDecimal quantity,
      Location location,
      Instant now) {
    InventoryMovement existing = movementRepository.findById(movementId).orElse(null);
    if (existing != null) {
      if (!existing.getHouseholdId().equals(householdId)) {
        throw new ResourceNotFoundException();
      }
      if (!existing.getItemId().equals(itemId) || existing.getType() != MovementType.ADD) {
        throw new InvalidInventoryDataException();
      }
      return;
    }
    movementRepository.save(
        new InventoryMovement(
            movementId,
            householdId,
            itemId,
            userId,
            MovementType.ADD,
            quantity,
            null,
            location,
            null,
            now));
  }

  /**
   * Upsert de sincronización: revive lotes borrados lógicamente (última escritura gana) y nunca
   * genera movimientos automáticos, porque el cliente ya envía los suyos como eventos nuevos.
   */
  public void syncUpsert(UUID householdId, UUID userId, UUID itemId, UpsertItemRequest request) {
    access.lockAsMember(householdId, userId);
    Instant now = clock.now();
    applyUpsert(householdId, userId, itemId, request, now, true, false);
  }

  /** Borrado lógico desde sincronización. Ya borrado es idempotente. */
  public void syncDelete(UUID householdId, UUID userId, UUID itemId) {
    access.lockAsMember(householdId, userId);
    Instant now = clock.now();
    InventoryItem item = itemRepository.findById(itemId).orElse(null);
    if (item == null || !item.getHouseholdId().equals(householdId)) {
      throw new ResourceNotFoundException();
    }
    if (item.getDeletedAt() != null) {
      return;
    }
    item.softDelete(userId, now);
  }

  private InventoryItemResponse applyUpsert(
      UUID householdId,
      UUID userId,
      UUID itemId,
      UpsertItemRequest request,
      Instant now,
      boolean allowRevive,
      boolean recordMovements) {
    validateItemRequest(householdId, request, now);
    String recipeRef = normalize(request.recipeRef());

    InventoryItem existing = itemRepository.findById(itemId).orElse(null);
    if (existing != null) {
      if (!existing.getHouseholdId().equals(householdId)) {
        throw new ResourceNotFoundException();
      }
      boolean deleted = existing.getDeletedAt() != null;
      if (deleted && !allowRevive) {
        throw new ResourceNotFoundException();
      }
      if (!deleted && sameDetails(existing, request, recipeRef)) {
        return mapper.toItemResponse(existing);
      }
      if (deleted) {
        existing.restore(userId, now);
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
          request.openedAt(),
          request.thawedAt(),
          recipeRef,
          request.portions(),
          locationSince,
          userId,
          now);
      if (recordMovements) {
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
      }
      return mapper.toItemResponse(existing);
    }

    InventoryItem item =
        createItem(householdId, userId, itemId, request, recipeRef, now, recordMovements);
    return mapper.toItemResponse(item);
  }

  private InventoryItem createItem(
      UUID householdId,
      UUID userId,
      UUID itemId,
      UpsertItemRequest request,
      String recipeRef,
      Instant now,
      boolean recordMovements) {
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
            request.openedAt(),
            request.thawedAt(),
            recipeRef,
            request.portions(),
            userId,
            now);
    itemRepository.save(item);
    if (recordMovements) {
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
    }
    return item;
  }

  public void delete(UUID householdId, UUID userId, UUID itemId) {
    access.lockAsMember(householdId, userId);
    Instant now = clock.now();
    InventoryItem item = loadActiveForUpdate(itemId, householdId);
    item.softDelete(userId, now);
    recalculationPort.recalculate(householdId, userId, now);
  }

  public InventoryItemResponse move(
      UUID householdId, UUID userId, UUID itemId, MoveItemRequest request) {
    access.lockAsMember(householdId, userId);
    Instant now = clock.now();
    InventoryItem item = loadActiveForUpdate(itemId, householdId);
    if (item.getLocation() == request.toLocation()) {
      throw new InvalidStateTransitionException();
    }
    validateExpiry(request.expiresOn(), request.expirySource(), item.getPurchasedOn());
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
    access.lockAsMember(householdId, userId);
    Instant now = clock.now();
    InventoryItem item = loadActiveForUpdate(itemId, householdId);
    if (item.getState() != ItemState.SEALED) {
      throw new InvalidStateTransitionException();
    }
    LocalDate expiresOn = request == null ? null : request.expiresOn();
    ExpirySource expirySource = request == null ? null : request.expirySource();
    validateExpiry(expiresOn, expirySource, item.getPurchasedOn());
    item.changeState(ItemState.OPENED, userId, now);
    item.markOpened(now, userId, now);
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
    access.lockAsMember(householdId, userId);
    Instant now = clock.now();
    InventoryItem item = loadActiveForUpdate(itemId, householdId);
    if (item.getLocation() != Location.FREEZER || item.getState() == ItemState.THAWED) {
      throw new InvalidStateTransitionException();
    }
    LocalDate expiresOn = request == null ? null : request.expiresOn();
    ExpirySource expirySource = request == null ? null : request.expirySource();
    validateExpiry(expiresOn, expirySource, item.getPurchasedOn());
    item.changeState(ItemState.THAWED, userId, now);
    item.markThawed(now, userId, now);
    if (expiresOn != null) {
      item.changeExpiry(expiresOn, expirySource, userId, now);
    }
    recordMovement(householdId, itemId, userId, MovementType.THAW, null, null, null, null, now);
    return mapper.toItemResponse(item);
  }

  public InventoryItemResponse consume(
      UUID householdId, UUID userId, UUID itemId, BigDecimal quantity) {
    access.lockAsMember(householdId, userId);
    Instant now = clock.now();
    InventoryItem item = loadActiveForUpdate(itemId, householdId);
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
    recalculationPort.recalculate(householdId, userId, now);
    return mapper.toItemResponse(item);
  }

  public InventoryItemResponse discard(
      UUID householdId, UUID userId, UUID itemId, BigDecimal quantity, String reason) {
    access.lockAsMember(householdId, userId);
    Instant now = clock.now();
    String cleanReason = normalize(reason);
    if (cleanReason == null) {
      throw new InvalidInventoryDataException();
    }
    InventoryItem item = loadActiveForUpdate(itemId, householdId);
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
    recalculationPort.recalculate(householdId, userId, now);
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

  private void validateItemRequest(UUID householdId, UpsertItemRequest request, Instant now) {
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
    validateReasonableInstant(request.openedAt(), now);
    validateReasonableInstant(request.thawedAt(), now);
  }

  /**
   * Valida los instantes de apertura/descongelación calculados por el cliente: mismo rango de
   * cordura que las fechas (2000..hoy + 50 años). Son opcionales (filas antiguas sin timestamp).
   */
  private void validateReasonableInstant(Instant value, Instant now) {
    if (value == null) {
      return;
    }
    Instant max = now.atOffset(java.time.ZoneOffset.UTC).plusYears(MAX_FUTURE_YEARS).toInstant();
    if (value.isBefore(MIN_REASONABLE_INSTANT) || value.isAfter(max)) {
      throw new InvalidInventoryDataException();
    }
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
        && Objects.equals(item.getOpenedAt(), request.openedAt())
        && Objects.equals(item.getThawedAt(), request.thawedAt())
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
