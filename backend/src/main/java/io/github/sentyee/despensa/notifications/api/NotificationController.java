package io.github.sentyee.despensa.notifications.api;

import io.github.sentyee.despensa.common.security.CurrentUser;
import io.github.sentyee.despensa.notifications.service.NotificationPreferencesService;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/households/{householdId}/notification-preferences")
public class NotificationController {

  private final NotificationPreferencesService preferencesService;
  private final CurrentUser currentUser;

  public NotificationController(
      NotificationPreferencesService preferencesService, CurrentUser currentUser) {
    this.preferencesService = preferencesService;
    this.currentUser = currentUser;
  }

  @GetMapping
  public NotificationPreferencesResponse get(@PathVariable UUID householdId) {
    return preferencesService.get(householdId, currentUser.id());
  }

  @PutMapping
  public NotificationPreferencesResponse save(
      @PathVariable UUID householdId, @Valid @RequestBody NotificationPreferencesRequest request) {
    return preferencesService.save(householdId, currentUser.id(), request);
  }
}
