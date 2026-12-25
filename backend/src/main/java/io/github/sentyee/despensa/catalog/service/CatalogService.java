package io.github.sentyee.despensa.catalog.service;

import io.github.sentyee.despensa.catalog.api.FoodResponse;
import io.github.sentyee.despensa.catalog.api.ShelfLifeRuleResponse;
import io.github.sentyee.despensa.catalog.domain.CatalogFoodRef;
import io.github.sentyee.despensa.catalog.domain.FoodCatalog;
import io.github.sentyee.despensa.catalog.mapper.CatalogMapper;
import io.github.sentyee.despensa.catalog.repository.FoodCatalogRepository;
import io.github.sentyee.despensa.catalog.repository.ShelfLifeRuleRepository;
import io.github.sentyee.despensa.common.domain.InvalidCatalogQueryException;
import java.text.Normalizer;
import java.time.DateTimeException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Punto de entrada del módulo catalog para otros módulos y para la API. Expone el catálogo global y
 * sus reglas de vida útil en modo solo lectura. Así inventory no toca los repositorios de catalog
 * directamente (regla de dependencia entre módulos).
 */
@Service
public class CatalogService {

  private final FoodCatalogRepository foodCatalogRepository;
  private final ShelfLifeRuleRepository shelfLifeRuleRepository;
  private final CatalogMapper mapper;

  public CatalogService(
      FoodCatalogRepository foodCatalogRepository,
      ShelfLifeRuleRepository shelfLifeRuleRepository,
      CatalogMapper mapper) {
    this.foodCatalogRepository = foodCatalogRepository;
    this.shelfLifeRuleRepository = shelfLifeRuleRepository;
    this.mapper = mapper;
  }

  @Transactional(readOnly = true)
  public boolean existsFood(UUID foodId) {
    return foodCatalogRepository.existsById(foodId);
  }

  @Transactional(readOnly = true)
  public Optional<String> findFoodGroup(UUID foodId) {
    return foodCatalogRepository.findById(foodId).map(FoodCatalog::getFoodGroup);
  }

  /** Grupos de alimentos del catálogo para un conjunto de ids, sin consultar uno a uno. */
  @Transactional(readOnly = true)
  public Map<UUID, String> findFoodGroups(Collection<UUID> foodIds) {
    if (foodIds == null || foodIds.isEmpty()) {
      return Map.of();
    }
    Map<UUID, String> groups = new HashMap<>();
    for (FoodCatalog food : foodCatalogRepository.findAllById(foodIds)) {
      groups.put(food.getId(), food.getFoodGroup());
    }
    return groups;
  }

  @Transactional(readOnly = true)
  public List<CatalogFoodRef> listFoodRefs() {
    return foodCatalogRepository.findAllByOrderByNameEsAsc().stream()
        .map(
            food ->
                new CatalogFoodRef(
                    food.getId(), food.getNameEs(), food.getNameEn(), food.getFoodGroup()))
        .toList();
  }

  @Transactional(readOnly = true)
  public List<FoodResponse> listFoods(String query) {
    String needle = normalize(query);
    return foodCatalogRepository.findAllByOrderByNameEsAsc().stream()
        .filter(food -> needle == null || matches(food, needle))
        .map(mapper::toFoodResponse)
        .toList();
  }

  @Transactional(readOnly = true)
  public List<ShelfLifeRuleResponse> listShelfLifeRules(String since) {
    Instant parsedSince = parseSince(since);
    var rules =
        parsedSince == null
            ? shelfLifeRuleRepository.findAllByOrderByUpdatedAtAscIdAsc()
            : shelfLifeRuleRepository.findByUpdatedAtAfterOrderByUpdatedAtAscIdAsc(parsedSince);
    return rules.stream().map(mapper::toRuleResponse).toList();
  }

  private static boolean matches(FoodCatalog food, String needle) {
    String nameEs = normalize(food.getNameEs());
    String nameEn = normalize(food.getNameEn());
    return (nameEs != null && nameEs.contains(needle))
        || (nameEn != null && nameEn.contains(needle));
  }

  private static Instant parseSince(String since) {
    if (since == null || since.isBlank()) {
      return null;
    }
    try {
      return OffsetDateTime.parse(since.trim()).toInstant();
    } catch (DateTimeException ex) {
      throw new InvalidCatalogQueryException();
    }
  }

  /** Minúsculas, sin acentos y con espacios colapsados para búsquedas es/en tolerantes. */
  private static String normalize(String value) {
    if (value == null) {
      return null;
    }
    String trimmed = value.trim();
    if (trimmed.isEmpty()) {
      return null;
    }
    String decomposed = Normalizer.normalize(trimmed, Normalizer.Form.NFD);
    return decomposed.replaceAll("\\p{M}+", "").toLowerCase(Locale.ROOT).replaceAll("\\s+", " ");
  }
}
