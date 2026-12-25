package io.github.sentyee.despensa.nutrition.service;

import io.github.sentyee.despensa.catalog.domain.FoodGroups;
import io.github.sentyee.despensa.nutrition.api.NutritionTargetsResponse;
import io.github.sentyee.despensa.nutrition.config.NutritionProperties;
import io.github.sentyee.despensa.nutrition.domain.NutritionTargetConfig;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.springframework.stereotype.Service;

/**
 * Expone la configuración nutricional de solo lectura. Valida al construir el bean (arranque) que
 * estén los nueve grupos conocidos, sin duplicados, con objetivos no negativos y equivalencias de
 * ración positivas. No tiene dependencias externas.
 */
@Service
public class NutritionService {

  private final NutritionTargetsResponse targets;
  private final List<NutritionTargetConfig> groupTargets;

  public NutritionService(NutritionProperties properties) {
    validate(properties);
    this.targets =
        new NutritionTargetsResponse(
            properties.version(),
            properties.updatedAt(),
            properties.groups().stream().map(NutritionService::toResponse).toList());
    this.groupTargets = properties.groups().stream().map(NutritionService::toConfig).toList();
  }

  public NutritionTargetsResponse getTargets() {
    return targets;
  }

  /** Configuración validada en la forma pura que consume el motor de equilibrio. */
  public List<NutritionTargetConfig> getGroupTargets() {
    return groupTargets;
  }

  private static void validate(NutritionProperties properties) {
    if (properties == null) {
      throw new IllegalStateException("nutrition: faltan las propiedades de configuración");
    }
    if (properties.version() == null || properties.version().isBlank()) {
      throw new IllegalStateException("nutrition.version es obligatorio");
    }
    if (properties.updatedAt() == null) {
      throw new IllegalStateException("nutrition.updated-at es obligatorio");
    }
    if (properties.groups() == null || properties.groups().isEmpty()) {
      throw new IllegalStateException("nutrition.groups es obligatorio");
    }

    Set<String> seen = new HashSet<>();
    for (NutritionProperties.GroupTarget entry : properties.groups()) {
      if (entry == null) {
        throw new IllegalStateException("nutrition.groups no admite entradas nulas");
      }
      if (!FoodGroups.isValid(entry.group())) {
        throw new IllegalStateException(
            "nutrition.groups contiene un grupo desconocido: " + entry.group());
      }
      if (!seen.add(entry.group())) {
        throw new IllegalStateException(
            "nutrition.groups contiene un grupo duplicado: " + entry.group());
      }
      BigDecimal target = entry.weeklyTargetRations();
      if (target == null || target.signum() < 0) {
        throw new IllegalStateException(
            "nutrition.groups["
                + entry.group()
                + "].weekly-target-rations debe ser mayor o igual que cero");
      }
      validateServing(entry.group(), entry.serving());
    }

    List<String> missing = new ArrayList<>();
    for (String group : FoodGroups.ALL) {
      if (!seen.contains(group)) {
        missing.add(group);
      }
    }
    if (!missing.isEmpty()) {
      throw new IllegalStateException(
          "nutrition.groups no define todos los grupos; faltan: " + String.join(", ", missing));
    }
  }

  private static void validateServing(String group, NutritionProperties.Serving serving) {
    if (serving == null) {
      throw new IllegalStateException("nutrition.groups[" + group + "].serving es obligatorio");
    }
    boolean hasAny =
        serving.grams() != null || serving.milliliters() != null || serving.units() != null;
    if (!hasAny) {
      throw new IllegalStateException(
          "nutrition.groups[" + group + "].serving debe definir al menos una unidad");
    }
    requirePositive(serving.grams(), group, "grams");
    requirePositive(serving.milliliters(), group, "milliliters");
    requirePositive(serving.units(), group, "units");
  }

  private static void requirePositive(BigDecimal value, String group, String field) {
    if (value != null && value.signum() <= 0) {
      throw new IllegalStateException(
          "nutrition.groups[" + group + "].serving." + field + " debe ser mayor que cero");
    }
  }

  private static NutritionTargetConfig toConfig(NutritionProperties.GroupTarget entry) {
    NutritionProperties.Serving serving = entry.serving();
    return new NutritionTargetConfig(
        entry.group(),
        entry.weeklyTargetRations(),
        new NutritionTargetConfig.Serving(serving.grams(), serving.milliliters(), serving.units()));
  }

  private static NutritionTargetsResponse.GroupTarget toResponse(
      NutritionProperties.GroupTarget entry) {
    NutritionProperties.Serving serving = entry.serving();
    return new NutritionTargetsResponse.GroupTarget(
        entry.group(),
        entry.weeklyTargetRations(),
        new NutritionTargetsResponse.Serving(
            serving.grams(), serving.milliliters(), serving.units()));
  }
}
