package io.github.sentyee.despensa.sync.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.sentyee.despensa.common.domain.InvalidInventoryDataException;
import io.github.sentyee.despensa.common.domain.InvalidShoppingDataException;
import io.github.sentyee.despensa.common.domain.ProductHasActiveItemsException;
import io.github.sentyee.despensa.common.domain.ResourceNotFoundException;
import io.github.sentyee.despensa.common.domain.ShoppingItemDuplicateException;
import io.github.sentyee.despensa.common.domain.ShoppingItemImmutableException;
import io.github.sentyee.despensa.common.service.DatabaseClock;
import io.github.sentyee.despensa.households.service.HouseholdAccess;
import io.github.sentyee.despensa.inventory.api.UpsertItemRequest;
import io.github.sentyee.despensa.inventory.api.UpsertProductRequest;
import io.github.sentyee.despensa.inventory.domain.InventoryItem;
import io.github.sentyee.despensa.inventory.domain.InventoryMovement;
import io.github.sentyee.despensa.inventory.domain.Location;
import io.github.sentyee.despensa.inventory.domain.MovementType;
import io.github.sentyee.despensa.inventory.domain.Product;
import io.github.sentyee.despensa.inventory.mapper.InventoryMapper;
import io.github.sentyee.despensa.inventory.repository.InventoryItemRepository;
import io.github.sentyee.despensa.inventory.repository.InventoryMovementRepository;
import io.github.sentyee.despensa.inventory.repository.ProductRepository;
import io.github.sentyee.despensa.inventory.service.InventoryItemService;
import io.github.sentyee.despensa.inventory.service.ProductService;
import io.github.sentyee.despensa.shopping.api.ShoppingItemPayload;
import io.github.sentyee.despensa.shopping.domain.ShoppingItem;
import io.github.sentyee.despensa.shopping.mapper.ShoppingMapper;
import io.github.sentyee.despensa.shopping.service.ShoppingService;
import io.github.sentyee.despensa.sync.api.SyncChange;
import io.github.sentyee.despensa.sync.api.SyncChangeRequest;
import io.github.sentyee.despensa.sync.api.SyncMovementPayload;
import io.github.sentyee.despensa.sync.api.SyncPullResponse;
import io.github.sentyee.despensa.sync.api.SyncPushRequest;
import io.github.sentyee.despensa.sync.api.SyncPushResponse;
import io.github.sentyee.despensa.sync.api.SyncResult;
import io.github.sentyee.despensa.sync.domain.SyncEntity;
import io.github.sentyee.despensa.sync.domain.SyncOperation;
import io.github.sentyee.despensa.sync.domain.SyncRejectReason;
import io.github.sentyee.despensa.sync.domain.SyncRejectedException;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validator;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Sincronización por deltas pull/push.
 *
 * <p><b>Pull:</b> bloquea la fila del hogar mientras lee las tres tablas. Así ningún escritor puede
 * asignar un timestamp y confirmar entre dos de las lecturas, y el cursor {@code (timestamp,
 * entidad, id)} avanza sin perder ni duplicar filas. Las entidades incluyen sus borrados lógicos
 * ({@code operation = DELETE}); los movimientos solo aparecen por {@code created_at}.
 *
 * <p><b>Push:</b> cada cambio se aplica en su propia transacción, en el orden recibido: un rechazo
 * hace rollback solo de ese cambio y no tumba los demás. Productos y lotes reutilizan las
 * validaciones de la Fase 1 con los métodos {@code sync*} (reviven lo borrado, no generan
 * movimientos). Los movimientos son append-only: insertar un UUID que ya existe en el hogar es
 * APPLIED sin cambios; un DELETE de movimiento se rechaza. Todos los timestamps y la auditoría los
 * pone el servidor con el reloj de base de datos.
 */
@Service
public class SyncService {

  private static final Logger log = LoggerFactory.getLogger(SyncService.class);

  private static final Comparator<SyncChange> CHANGE_ORDER =
      Comparator.comparing(SyncChange::updatedAt)
          .thenComparing(change -> change.entity().key())
          .thenComparing(change -> change.id().toString());

  private final ProductRepository productRepository;
  private final InventoryItemRepository itemRepository;
  private final InventoryMovementRepository movementRepository;
  private final ProductService productService;
  private final InventoryItemService itemService;
  private final ShoppingService shoppingService;
  private final HouseholdAccess access;
  private final InventoryMapper mapper;
  private final ShoppingMapper shoppingMapper;
  private final ObjectMapper objectMapper;
  private final Validator validator;
  private final DatabaseClock clock;
  private final TransactionTemplate transactionTemplate;

  public SyncService(
      ProductRepository productRepository,
      InventoryItemRepository itemRepository,
      InventoryMovementRepository movementRepository,
      ProductService productService,
      InventoryItemService itemService,
      ShoppingService shoppingService,
      HouseholdAccess access,
      InventoryMapper mapper,
      ShoppingMapper shoppingMapper,
      ObjectMapper objectMapper,
      Validator validator,
      DatabaseClock clock,
      PlatformTransactionManager transactionManager) {
    this.productRepository = productRepository;
    this.itemRepository = itemRepository;
    this.movementRepository = movementRepository;
    this.productService = productService;
    this.itemService = itemService;
    this.shoppingService = shoppingService;
    this.access = access;
    this.mapper = mapper;
    this.shoppingMapper = shoppingMapper;
    this.objectMapper = objectMapper;
    this.validator = validator;
    this.clock = clock;
    this.transactionTemplate = new TransactionTemplate(transactionManager);
  }

  @Transactional
  public SyncPullResponse pull(UUID householdId, UUID userId, String since) {
    // Lock de hogar: serializa el pull con cualquier escritura de inventario (REST o push). Se
    // comprueba pertenencia antes de mirar el cursor para que un hogar ajeno siempre dé 404.
    access.lockAsMember(householdId, userId);
    SyncCursor cursor = decodeSince(since);
    Instant sinceTimestamp = cursor == null ? null : cursor.timestamp();

    List<SyncChange> changes = new ArrayList<>();
    List<Product> products =
        sinceTimestamp == null
            ? productRepository.findByHouseholdId(householdId)
            : productRepository.findByHouseholdIdAndUpdatedAtGreaterThanEqual(
                householdId, sinceTimestamp);
    for (Product product : products) {
      changes.add(
          new SyncChange(
              SyncEntity.PRODUCT,
              product.getId(),
              product.getDeletedAt() == null ? SyncOperation.UPSERT : SyncOperation.DELETE,
              mapper.toProductResponse(product),
              product.getUpdatedAt()));
    }

    List<InventoryItem> items =
        sinceTimestamp == null
            ? itemRepository.findByHouseholdId(householdId)
            : itemRepository.findByHouseholdIdAndUpdatedAtGreaterThanEqual(
                householdId, sinceTimestamp);
    for (InventoryItem item : items) {
      changes.add(
          new SyncChange(
              SyncEntity.INVENTORY_ITEM,
              item.getId(),
              item.getDeletedAt() == null ? SyncOperation.UPSERT : SyncOperation.DELETE,
              mapper.toItemResponse(item),
              item.getUpdatedAt()));
    }

    List<InventoryMovement> movements =
        sinceTimestamp == null
            ? movementRepository.findByHouseholdId(householdId)
            : movementRepository.findByHouseholdIdAndCreatedAtGreaterThanEqual(
                householdId, sinceTimestamp);
    for (InventoryMovement movement : movements) {
      changes.add(
          new SyncChange(
              SyncEntity.INVENTORY_MOVEMENT,
              movement.getId(),
              SyncOperation.UPSERT,
              mapper.toMovementResponse(movement),
              movement.getCreatedAt()));
    }

    List<ShoppingItem> shoppingItems = shoppingService.listForSync(householdId, sinceTimestamp);
    for (ShoppingItem item : shoppingItems) {
      changes.add(
          new SyncChange(
              SyncEntity.SHOPPING_ITEM,
              item.getId(),
              item.getDeletedAt() == null ? SyncOperation.UPSERT : SyncOperation.DELETE,
              shoppingMapper.toResponse(item),
              item.getUpdatedAt()));
    }

    changes.sort(CHANGE_ORDER);
    if (cursor != null) {
      SyncCursor strictCursor = cursor;
      changes.removeIf(
          change -> !strictCursor.isBefore(change.updatedAt(), change.entity(), change.id()));
    }

    String nextCursor;
    if (changes.isEmpty()) {
      nextCursor = cursor == null ? null : cursor.encode();
    } else {
      SyncChange last = changes.get(changes.size() - 1);
      nextCursor = new SyncCursor(last.updatedAt(), last.entity(), last.id()).encode();
    }
    return new SyncPullResponse(changes, nextCursor);
  }

  public SyncPushResponse push(UUID householdId, UUID userId, SyncPushRequest request) {
    access.requireMember(householdId, userId);
    List<SyncResult> results = new ArrayList<>();
    for (SyncChangeRequest change : request.changes()) {
      results.add(applyChange(householdId, userId, change));
    }
    return new SyncPushResponse(results);
  }

  private SyncResult applyChange(UUID householdId, UUID userId, SyncChangeRequest change) {
    try {
      transactionTemplate.executeWithoutResult(
          status -> applyInTransaction(householdId, userId, change));
      return SyncResult.applied(change.entity(), change.id());
    } catch (SyncRejectedException ex) {
      return SyncResult.rejected(change.entity(), change.id(), ex.getReason());
    } catch (InvalidInventoryDataException | InvalidShoppingDataException ex) {
      return SyncResult.rejected(change.entity(), change.id(), SyncRejectReason.INVALID_PAYLOAD);
    } catch (ShoppingItemDuplicateException ex) {
      return SyncResult.rejected(
          change.entity(), change.id(), SyncRejectReason.SHOPPING_ITEM_DUPLICATE);
    } catch (ShoppingItemImmutableException ex) {
      return SyncResult.rejected(
          change.entity(), change.id(), SyncRejectReason.SHOPPING_ITEM_IMMUTABLE);
    } catch (ResourceNotFoundException ex) {
      return SyncResult.rejected(change.entity(), change.id(), SyncRejectReason.NOT_FOUND);
    } catch (ProductHasActiveItemsException ex) {
      return SyncResult.rejected(
          change.entity(), change.id(), SyncRejectReason.PRODUCT_HAS_ACTIVE_ITEMS);
    } catch (DataIntegrityViolationException ex) {
      log.warn(
          "Cambio de sincronización rechazado por violar una restricción de base de datos: {} {}",
          change.entity(),
          change.id(),
          ex);
      SyncRejectReason reason =
          change.entity() == SyncEntity.SHOPPING_ITEM && violatesShoppingPendingUnique(ex)
              ? SyncRejectReason.SHOPPING_ITEM_DUPLICATE
              : SyncRejectReason.INVALID_PAYLOAD;
      return SyncResult.rejected(change.entity(), change.id(), reason);
    }
  }

  private boolean violatesShoppingPendingUnique(DataIntegrityViolationException ex) {
    Throwable cause = ex.getMostSpecificCause();
    String message = cause == null ? null : cause.getMessage();
    return message != null && message.contains("uq_shopping_items_pending_product");
  }

  private void applyInTransaction(UUID householdId, UUID userId, SyncChangeRequest change) {
    if (change.operation() == SyncOperation.DELETE) {
      applyDelete(householdId, userId, change);
      return;
    }
    switch (change.entity()) {
      case PRODUCT ->
          productService.syncUpsert(
              householdId,
              userId,
              change.id(),
              parsePayload(change.payload(), UpsertProductRequest.class));
      case INVENTORY_ITEM ->
          itemService.syncUpsert(
              householdId,
              userId,
              change.id(),
              parsePayload(change.payload(), UpsertItemRequest.class));
      case INVENTORY_MOVEMENT ->
          applyMovementUpsert(
              householdId,
              userId,
              change.id(),
              parsePayload(change.payload(), SyncMovementPayload.class));
      case SHOPPING_ITEM ->
          shoppingService.syncUpsert(
              householdId,
              userId,
              change.id(),
              parsePayload(change.payload(), ShoppingItemPayload.class));
    }
  }

  private void applyDelete(UUID householdId, UUID userId, SyncChangeRequest change) {
    switch (change.entity()) {
      case PRODUCT -> productService.syncDelete(householdId, userId, change.id());
      case INVENTORY_ITEM -> itemService.syncDelete(householdId, userId, change.id());
      case INVENTORY_MOVEMENT ->
          throw new SyncRejectedException(SyncRejectReason.MOVEMENT_IMMUTABLE);
      case SHOPPING_ITEM -> shoppingService.syncDelete(householdId, userId, change.id());
    }
  }

  private void applyMovementUpsert(
      UUID householdId, UUID userId, UUID movementId, SyncMovementPayload payload) {
    access.lockAsMember(householdId, userId);
    Instant now = clock.now();
    validateMovementPayload(payload);

    InventoryMovement existing = movementRepository.findById(movementId).orElse(null);
    if (existing != null) {
      if (!existing.getHouseholdId().equals(householdId)) {
        throw new ResourceNotFoundException();
      }
      // Mismo UUID en el mismo hogar: reintento idempotente, no se toca nada.
      return;
    }

    InventoryItem item =
        itemRepository
            .findByIdAndHouseholdId(payload.itemId(), householdId)
            .orElseThrow(ResourceNotFoundException::new);
    movementRepository.save(
        new InventoryMovement(
            movementId,
            householdId,
            item.getId(),
            userId,
            payload.type(),
            payload.quantityDelta(),
            payload.fromLocation(),
            payload.toLocation(),
            normalize(payload.reason()),
            now));
  }

  private void validateMovementPayload(SyncMovementPayload payload) {
    MovementType type = payload.type();
    BigDecimal delta = payload.quantityDelta();
    Location from = payload.fromLocation();
    Location to = payload.toLocation();
    String reason = normalize(payload.reason());

    boolean valid;
    switch (type) {
      case ADD -> valid = delta != null && delta.signum() > 0;
      case CONSUME, DISCARD -> valid = delta != null && delta.signum() < 0;
      case ADJUST -> valid = delta != null;
      case MOVE -> valid = delta == null && from != null && to != null && from != to;
      case OPEN, THAW -> valid = delta == null;
      default -> valid = false;
    }
    if (!valid || (type == MovementType.DISCARD && reason == null)) {
      throw new SyncRejectedException(SyncRejectReason.INVALID_PAYLOAD);
    }
  }

  private <T> T parsePayload(JsonNode payload, Class<T> type) {
    if (payload == null || payload.isNull() || !payload.isObject()) {
      throw new SyncRejectedException(SyncRejectReason.INVALID_PAYLOAD);
    }
    T value;
    try {
      value = objectMapper.treeToValue(payload, type);
    } catch (JsonProcessingException | IllegalArgumentException ex) {
      throw new SyncRejectedException(SyncRejectReason.INVALID_PAYLOAD);
    }
    if (value == null) {
      throw new SyncRejectedException(SyncRejectReason.INVALID_PAYLOAD);
    }
    Set<ConstraintViolation<T>> violations = validator.validate(value);
    if (!violations.isEmpty()) {
      throw new SyncRejectedException(SyncRejectReason.INVALID_PAYLOAD);
    }
    return value;
  }

  private SyncCursor decodeSince(String since) {
    if (since == null || since.isBlank()) {
      return null;
    }
    return SyncCursor.decode(since);
  }

  private String normalize(String value) {
    if (value == null) {
      return null;
    }
    String trimmed = value.trim();
    return trimmed.isEmpty() ? null : trimmed;
  }
}
