package io.github.sentyee.despensa.inventory.api;

import io.github.sentyee.despensa.common.api.PagedResponse;
import io.github.sentyee.despensa.common.security.CurrentUser;
import io.github.sentyee.despensa.inventory.domain.ItemKind;
import io.github.sentyee.despensa.inventory.domain.ItemState;
import io.github.sentyee.despensa.inventory.domain.Location;
import io.github.sentyee.despensa.inventory.service.InventoryItemService;
import jakarta.validation.Valid;
import java.time.LocalDate;
import java.util.UUID;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/households/{householdId}/items")
public class InventoryItemController {

  private static final int MAX_PAGE_SIZE = 100;

  private final InventoryItemService itemService;
  private final CurrentUser currentUser;

  public InventoryItemController(InventoryItemService itemService, CurrentUser currentUser) {
    this.itemService = itemService;
    this.currentUser = currentUser;
  }

  @GetMapping
  public PagedResponse<InventoryItemResponse> list(
      @PathVariable UUID householdId,
      @RequestParam(required = false) Location location,
      @RequestParam(required = false) ItemState state,
      @RequestParam(required = false) ItemKind kind,
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
          LocalDate expiringBefore,
      @RequestParam(required = false) String q,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "20") int size) {
    return itemService.list(
        householdId,
        currentUser.id(),
        location,
        state,
        kind,
        expiringBefore,
        q,
        PageRequest.of(
            safePage(page),
            safeSize(size),
            Sort.by("createdAt").ascending().and(Sort.by("id").ascending())));
  }

  @PutMapping("/{itemId}")
  public InventoryItemResponse upsert(
      @PathVariable UUID householdId,
      @PathVariable UUID itemId,
      @Valid @RequestBody UpsertItemRequest request) {
    return itemService.upsert(householdId, currentUser.id(), itemId, request);
  }

  @DeleteMapping("/{itemId}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void delete(@PathVariable UUID householdId, @PathVariable UUID itemId) {
    itemService.delete(householdId, currentUser.id(), itemId);
  }

  @PostMapping("/{itemId}/move")
  public InventoryItemResponse move(
      @PathVariable UUID householdId,
      @PathVariable UUID itemId,
      @Valid @RequestBody MoveItemRequest request) {
    return itemService.move(householdId, currentUser.id(), itemId, request);
  }

  @PostMapping("/{itemId}/open")
  public InventoryItemResponse open(
      @PathVariable UUID householdId,
      @PathVariable UUID itemId,
      @Valid @RequestBody(required = false) ExpiryUpdateRequest request) {
    return itemService.open(householdId, currentUser.id(), itemId, request);
  }

  @PostMapping("/{itemId}/thaw")
  public InventoryItemResponse thaw(
      @PathVariable UUID householdId,
      @PathVariable UUID itemId,
      @Valid @RequestBody(required = false) ExpiryUpdateRequest request) {
    return itemService.thaw(householdId, currentUser.id(), itemId, request);
  }

  @PostMapping("/{itemId}/consume")
  public InventoryItemResponse consume(
      @PathVariable UUID householdId,
      @PathVariable UUID itemId,
      @Valid @RequestBody ConsumeItemRequest request) {
    return itemService.consume(householdId, currentUser.id(), itemId, request.quantity());
  }

  @PostMapping("/{itemId}/discard")
  public InventoryItemResponse discard(
      @PathVariable UUID householdId,
      @PathVariable UUID itemId,
      @Valid @RequestBody DiscardItemRequest request) {
    return itemService.discard(
        householdId, currentUser.id(), itemId, request.quantity(), request.reason());
  }

  @GetMapping("/{itemId}/movements")
  public PagedResponse<InventoryMovementResponse> listMovements(
      @PathVariable UUID householdId,
      @PathVariable UUID itemId,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "20") int size) {
    return itemService.listMovements(
        householdId,
        currentUser.id(),
        itemId,
        PageRequest.of(safePage(page), safeSize(size), Sort.by("createdAt").descending()));
  }

  private int safePage(int page) {
    return Math.max(page, 0);
  }

  private int safeSize(int size) {
    return Math.min(Math.max(size, 1), MAX_PAGE_SIZE);
  }
}
