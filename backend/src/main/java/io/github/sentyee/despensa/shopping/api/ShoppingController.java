package io.github.sentyee.despensa.shopping.api;

import io.github.sentyee.despensa.common.api.PagedResponse;
import io.github.sentyee.despensa.common.security.CurrentUser;
import io.github.sentyee.despensa.shopping.domain.ShoppingStatus;
import io.github.sentyee.despensa.shopping.service.ShoppingService;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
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
@RequestMapping("/api/v1/households/{householdId}")
public class ShoppingController {

  private static final int MAX_PAGE_SIZE = 100;

  private final ShoppingService shoppingService;
  private final CurrentUser currentUser;

  public ShoppingController(ShoppingService shoppingService, CurrentUser currentUser) {
    this.shoppingService = shoppingService;
    this.currentUser = currentUser;
  }

  @GetMapping("/shopping-items")
  public PagedResponse<ShoppingItemResponse> list(
      @PathVariable UUID householdId,
      @RequestParam(required = false) ShoppingStatus status,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "20") int size) {
    return shoppingService.list(
        householdId,
        currentUser.id(),
        status,
        PageRequest.of(
            safePage(page),
            safeSize(size),
            Sort.by("createdAt").ascending().and(Sort.by("id").ascending())));
  }

  @PutMapping("/shopping-items/{itemId}")
  public ShoppingItemResponse upsert(
      @PathVariable UUID householdId,
      @PathVariable UUID itemId,
      @Valid @RequestBody UpsertShoppingItemRequest request) {
    return shoppingService.upsertManual(householdId, currentUser.id(), itemId, request);
  }

  @DeleteMapping("/shopping-items/{itemId}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void delete(@PathVariable UUID householdId, @PathVariable UUID itemId) {
    shoppingService.delete(householdId, currentUser.id(), itemId);
  }

  @PostMapping("/shopping-items/{itemId}/buy")
  public ShoppingItemResponse buy(
      @PathVariable UUID householdId,
      @PathVariable UUID itemId,
      @Valid @RequestBody BuyShoppingItemRequest request) {
    return shoppingService.buy(householdId, currentUser.id(), itemId, request);
  }

  @PostMapping("/shopping/refresh")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void refresh(@PathVariable UUID householdId) {
    shoppingService.refresh(householdId, currentUser.id());
  }

  private int safePage(int page) {
    return Math.max(page, 0);
  }

  private int safeSize(int size) {
    return Math.min(Math.max(size, 1), MAX_PAGE_SIZE);
  }
}
