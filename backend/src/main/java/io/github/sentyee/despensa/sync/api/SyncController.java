package io.github.sentyee.despensa.sync.api;

import io.github.sentyee.despensa.common.security.CurrentUser;
import io.github.sentyee.despensa.sync.service.SyncService;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/households/{householdId}/sync")
public class SyncController {

  private final SyncService syncService;
  private final CurrentUser currentUser;

  public SyncController(SyncService syncService, CurrentUser currentUser) {
    this.syncService = syncService;
    this.currentUser = currentUser;
  }

  @GetMapping("/pull")
  public SyncPullResponse pull(
      @PathVariable UUID householdId, @RequestParam(required = false) String since) {
    return syncService.pull(householdId, currentUser.id(), since);
  }

  @PostMapping("/push")
  public SyncPushResponse push(
      @PathVariable UUID householdId, @Valid @RequestBody SyncPushRequest request) {
    return syncService.push(householdId, currentUser.id(), request);
  }
}
