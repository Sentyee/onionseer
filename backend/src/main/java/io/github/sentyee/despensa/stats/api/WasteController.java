package io.github.sentyee.despensa.stats.api;

import io.github.sentyee.despensa.common.security.CurrentUser;
import io.github.sentyee.despensa.stats.service.WasteStatsService;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Estadísticas de desperdicio del propio hogar. Cualquier miembro puede consultar; hogar ajeno o
 * no-miembro 404.
 */
@RestController
@RequestMapping("/api/v1/households/{householdId}/stats")
public class WasteController {

  private final WasteStatsService wasteStatsService;
  private final CurrentUser currentUser;

  public WasteController(WasteStatsService wasteStatsService, CurrentUser currentUser) {
    this.wasteStatsService = wasteStatsService;
    this.currentUser = currentUser;
  }

  @GetMapping("/waste")
  public WasteStatsResponse waste(
      @PathVariable UUID householdId,
      @RequestParam(required = false) String from,
      @RequestParam(required = false) String to) {
    return wasteStatsService.getWaste(householdId, currentUser.id(), from, to);
  }
}
