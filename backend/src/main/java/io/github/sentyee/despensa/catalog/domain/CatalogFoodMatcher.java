package io.github.sentyee.despensa.catalog.domain;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;

/**
 * Heurística determinista de coincidencia por nombre con el catálogo, espejo de la sugerencia de la
 * app: todos los tokens de `name_es` o `name_en` del alimento deben aparecer en el nombre del
 * producto. Gana la coincidencia más específica; si hay empate entre alimentos distintos no se
 * sugiere ninguno. Si se conoce el grupo, solo se consideran alimentos de ese grupo.
 */
public final class CatalogFoodMatcher {

  private CatalogFoodMatcher() {}

  public static Optional<CatalogFoodRef> matchByName(
      List<CatalogFoodRef> foods, String productName, String requiredGroup) {
    if (foods == null || productName == null || productName.isBlank()) {
      return Optional.empty();
    }
    Set<String> queryTokens = new HashSet<>(tokenize(productName));
    if (queryTokens.isEmpty()) {
      return Optional.empty();
    }

    List<Candidate> candidates = new ArrayList<>();
    for (CatalogFoodRef food : foods) {
      if (requiredGroup != null && !requiredGroup.equals(food.foodGroup())) {
        continue;
      }
      int bestTokenCount = 0;
      int bestNameLength = 0;
      for (String name : List.of(food.nameEs(), food.nameEn())) {
        List<String> nameTokens = tokenize(name);
        if (nameTokens.isEmpty() || !queryTokens.containsAll(nameTokens)) {
          continue;
        }
        int normalizedLength = normalize(name).length();
        if (nameTokens.size() > bestTokenCount
            || (nameTokens.size() == bestTokenCount && normalizedLength > bestNameLength)) {
          bestTokenCount = nameTokens.size();
          bestNameLength = normalizedLength;
        }
      }
      if (bestTokenCount > 0) {
        candidates.add(new Candidate(food, bestTokenCount, bestNameLength));
      }
    }
    if (candidates.isEmpty()) {
      return Optional.empty();
    }
    candidates.sort(
        Comparator.comparingInt(Candidate::tokenCount)
            .reversed()
            .thenComparing(Comparator.comparingInt(Candidate::nameLength).reversed())
            .thenComparing(candidate -> candidate.food().id()));
    Candidate top = candidates.get(0);
    long tied =
        candidates.stream()
            .filter(
                candidate ->
                    candidate.tokenCount() == top.tokenCount()
                        && candidate.nameLength() == top.nameLength())
            .count();
    return tied == 1 ? Optional.of(top.food()) : Optional.empty();
  }

  /** Busca un alimento por nombre exacto (normalizado) en español o inglés. */
  public static Optional<CatalogFoodRef> findByExactName(
      List<CatalogFoodRef> foods, String name, String requiredGroup) {
    if (foods == null || name == null || name.isBlank()) {
      return Optional.empty();
    }
    String needle = normalize(name);
    for (CatalogFoodRef food : foods) {
      if (requiredGroup != null && !requiredGroup.equals(food.foodGroup())) {
        continue;
      }
      if (normalize(food.nameEs()).equals(needle) || normalize(food.nameEn()).equals(needle)) {
        return Optional.of(food);
      }
    }
    return Optional.empty();
  }

  /** Minúsculas, sin acentos y con espacios colapsados (mismo criterio que la app). */
  static String normalize(String value) {
    if (value == null) {
      return "";
    }
    return Normalizer.normalize(value, Normalizer.Form.NFD)
        .replaceAll("\\p{M}+", "")
        .toLowerCase(Locale.ROOT)
        .trim()
        .replaceAll("\\s+", " ");
  }

  private static List<String> tokenize(String value) {
    String normalized = normalize(value);
    if (normalized.isEmpty()) {
      return List.of();
    }
    String[] parts = normalized.split("[^a-z0-9]+");
    List<String> tokens = new ArrayList<>();
    for (String part : parts) {
      if (!part.isEmpty()) {
        tokens.add(part);
      }
    }
    return tokens;
  }

  private record Candidate(CatalogFoodRef food, int tokenCount, int nameLength) {}
}
