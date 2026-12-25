package io.github.sentyee.despensa.receipts.api;

import io.github.sentyee.despensa.common.security.CurrentUser;
import io.github.sentyee.despensa.receipts.service.StoreService;
import java.util.List;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Tiendas del hogar para el selector de revisión de tickets. */
@RestController
@RequestMapping("/api/v1/households/{householdId}/stores")
public class StoreController {

  private final StoreService storeService;
  private final CurrentUser currentUser;

  public StoreController(StoreService storeService, CurrentUser currentUser) {
    this.storeService = storeService;
    this.currentUser = currentUser;
  }

  @GetMapping
  public List<StoreResponse> list(@PathVariable UUID householdId) {
    return storeService.list(householdId, currentUser.id());
  }
}
