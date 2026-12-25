package io.github.sentyee.despensa.nutrition.api;

import io.github.sentyee.despensa.common.security.CurrentUser;
import io.github.sentyee.despensa.nutrition.service.DietSuggestionService;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Sugerencias de compra de dieta para la semana en curso (cualquier miembro; ajeno 404). */
@RestController
@RequestMapping("/api/v1/households/{householdId}/shopping")
public class DietSuggestionController {

  private final DietSuggestionService suggestionService;
  private final CurrentUser currentUser;

  public DietSuggestionController(
      DietSuggestionService suggestionService, CurrentUser currentUser) {
    this.suggestionService = suggestionService;
    this.currentUser = currentUser;
  }

  @GetMapping("/diet-suggestions")
  public DietSuggestionsResponse suggestions(@PathVariable UUID householdId) {
    return suggestionService.getSuggestions(householdId, currentUser.id());
  }
}
