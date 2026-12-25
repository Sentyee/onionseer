package io.github.sentyee.despensa.nutrition.domain;

import io.github.sentyee.despensa.catalog.domain.FoodGroups;
import io.github.sentyee.despensa.inventory.domain.ItemKind;
import io.github.sentyee.despensa.inventory.domain.MovementType;
import io.github.sentyee.despensa.inventory.domain.Unit;
import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Motor puro del equilibrio semanal por grupos de alimentos.
 *
 * <p>Solo cuentan movimientos {@code CONSUME} del hogar en la semana local lunes-domingo (los
 * {@code DISCARD} no cuentan). El grupo se resuelve por {@code product.catalogFoodId ->
 * catalog_food.food_group}, después por {@code product.foodGroup} y, si no hay grupo resoluble, la
 * cantidad se informa como {@code SIN_CLASIFICAR} usando las equivalencias de {@code OTROS} solo
 * como conversor genérico, sin asignar el grupo OTROS. Las cantidades no convertibles se avisan y
 * no se inventan densidades. Los platos preparados cuentan siempre como {@code PLATO_PREPARADO}: si
 * tienen {@code portions}, se reparten proporcionalmente a la cantidad original del lote antes de
 * su primer consumo/descarte; si no, se usan las equivalencias de ración del grupo.
 *
 * <p>Las raciones son estimaciones redondeadas a 3 decimales (HALF_UP) al presentar el resultado.
 */
public final class NutritionBalanceCalculator {

  private static final BigDecimal THOUSAND = new BigDecimal("1000");
  private static final MathContext DIVISION_CONTEXT = MathContext.DECIMAL128;
  private static final int RATION_SCALE = 3;
  private static final BigDecimal ZERO = BigDecimal.ZERO;

  private NutritionBalanceCalculator() {}

  public static NutritionBalanceResult calculate(
      UUID householdId,
      List<NutritionTargetConfig> targets,
      NutritionWeek week,
      ZoneId zone,
      NutritionLedgerData ledger) {
    Map<String, NutritionTargetConfig> configByGroup = new LinkedHashMap<>();
    for (NutritionTargetConfig config : targets) {
      configByGroup.put(config.group(), config);
    }
    NutritionTargetConfig otros = configByGroup.get(FoodGroups.OTROS);
    if (otros == null) {
      throw new IllegalArgumentException("nutrition targets must include OTROS");
    }

    Map<String, BigDecimal> exactByGroup = new LinkedHashMap<>();
    for (NutritionTargetConfig config : targets) {
      exactByGroup.put(config.group(), ZERO);
    }
    BigDecimal exactUnclassified = ZERO;
    int unclassifiedCount = 0;
    int unconvertibleCount = 0;

    Map<UUID, BigDecimal> batchQuantityByItem =
        batchQuantities(householdId, ledger.itemMovements());

    for (NutritionMovementData movement : ledger.weekConsumeMovements()) {
      if (movement == null
          || !householdId.equals(movement.householdId())
          || movement.type() != MovementType.CONSUME
          || movement.quantityDelta() == null
          || movement.quantityDelta().signum() == 0
          || movement.createdAt() == null) {
        continue;
      }
      LocalDate localDay = LocalDate.ofInstant(movement.createdAt(), zone);
      if (localDay.isBefore(week.weekStart()) || localDay.isAfter(week.weekEnd())) {
        continue;
      }

      BigDecimal consumed = movement.quantityDelta().abs();
      NutritionItemData item = ledger.items().get(movement.itemId());
      if (item == null || !householdId.equals(item.householdId())) {
        unconvertibleCount++;
        continue;
      }

      String group = resolveGroup(householdId, item, ledger);
      BigDecimal rations = null;
      if (group != null) {
        NutritionTargetConfig config = configByGroup.get(group);
        if (config != null) {
          rations = convertForGroup(consumed, item, config, batchQuantityByItem);
          if (rations != null) {
            exactByGroup.merge(group, rations, BigDecimal::add);
            continue;
          }
        }
      }

      // Sin grupo resoluble o sin equivalencia para su unidad: se intenta expresar como
      // SIN_CLASIFICAR con el conversor genérico de OTROS, sin asignarle ese grupo.
      BigDecimal generic = convertByServing(consumed, item.unit(), otros.serving());
      if (generic != null) {
        exactUnclassified = exactUnclassified.add(generic);
        unclassifiedCount++;
      } else {
        unconvertibleCount++;
      }
    }

    List<NutritionBalanceResult.GroupBalance> groups = new ArrayList<>();
    BigDecimal classifiedTotal = ZERO;
    BigDecimal targetTotal = ZERO;
    for (NutritionTargetConfig config : targets) {
      BigDecimal rations = normalize(exactByGroup.getOrDefault(config.group(), ZERO));
      BigDecimal target = config.weeklyTargetRations();
      groups.add(
          new NutritionBalanceResult.GroupBalance(
              config.group(), rations, target, statusFor(week, rations, target)));
      classifiedTotal = classifiedTotal.add(rations);
      targetTotal = targetTotal.add(target);
    }
    BigDecimal unclassifiedOut = normalize(exactUnclassified);
    BigDecimal classifiedOut = normalize(classifiedTotal);
    BigDecimal totalOut = normalize(classifiedOut.add(unclassifiedOut));
    BigDecimal targetOut = normalize(targetTotal);

    List<NutritionBalanceResult.Warning> warnings = new ArrayList<>();
    if (unclassifiedCount > 0) {
      warnings.add(
          new NutritionBalanceResult.Warning(
              NutritionBalanceResult.WarningCode.UNCLASSIFIED_CONSUMPTIONS, unclassifiedCount));
    }
    if (unconvertibleCount > 0) {
      warnings.add(
          new NutritionBalanceResult.Warning(
              NutritionBalanceResult.WarningCode.UNCONVERTIBLE_CONSUMPTIONS, unconvertibleCount));
    }

    return new NutritionBalanceResult(
        week.weekStart(),
        week.weekEnd(),
        week.inProgress(),
        week.elapsedDays(),
        List.copyOf(groups),
        unclassifiedOut,
        new NutritionBalanceResult.Totals(classifiedOut, unclassifiedOut, totalOut, targetOut),
        List.copyOf(warnings));
  }

  private static String resolveGroup(
      UUID householdId, NutritionItemData item, NutritionLedgerData ledger) {
    if (item.kind() == ItemKind.PREPARED_DISH) {
      return FoodGroups.PLATO_PREPARADO;
    }
    if (item.kind() != ItemKind.INGREDIENT || item.productId() == null) {
      return null;
    }
    NutritionProductData product = ledger.products().get(item.productId());
    if (product == null || !householdId.equals(product.householdId())) {
      return null;
    }
    if (product.catalogFoodId() != null) {
      String catalogGroup = ledger.catalogFoodGroups().get(product.catalogFoodId());
      if (FoodGroups.isValid(catalogGroup)) {
        return catalogGroup;
      }
    }
    return FoodGroups.isValid(product.foodGroup()) ? product.foodGroup() : null;
  }

  /**
   * Cantidad original del lote antes de su primer consumo o descarte. Sirve para repartir las
   * {@code portions} de un plato preparado de forma proporcional a lo consumido.
   */
  private static Map<UUID, BigDecimal> batchQuantities(
      UUID householdId, List<NutritionMovementData> itemMovements) {
    Map<UUID, List<NutritionMovementData>> byItem = new HashMap<>();
    for (NutritionMovementData movement : itemMovements) {
      if (movement == null
          || !householdId.equals(movement.householdId())
          || movement.itemId() == null) {
        continue;
      }
      byItem.computeIfAbsent(movement.itemId(), key -> new ArrayList<>()).add(movement);
    }
    Comparator<NutritionMovementData> order =
        Comparator.comparing(
                NutritionMovementData::createdAt, Comparator.nullsLast(Comparator.naturalOrder()))
            .thenComparing(movement -> movement.id() == null ? "" : movement.id().toString());
    Map<UUID, BigDecimal> result = new HashMap<>();
    for (Map.Entry<UUID, List<NutritionMovementData>> entry : byItem.entrySet()) {
      List<NutritionMovementData> movements = entry.getValue();
      movements.sort(order);
      BigDecimal running = ZERO;
      for (NutritionMovementData movement : movements) {
        if (movement.type() == MovementType.CONSUME || movement.type() == MovementType.DISCARD) {
          result.put(entry.getKey(), running);
          break;
        }
        if (movement.quantityDelta() != null) {
          running = running.add(movement.quantityDelta());
        }
      }
    }
    return result;
  }

  private static BigDecimal convertForGroup(
      BigDecimal consumed,
      NutritionItemData item,
      NutritionTargetConfig config,
      Map<UUID, BigDecimal> batchQuantityByItem) {
    if (FoodGroups.PLATO_PREPARADO.equals(config.group())
        && item.kind() == ItemKind.PREPARED_DISH
        && item.portions() != null
        && item.portions() > 0) {
      BigDecimal batchQuantity = batchQuantityByItem.get(item.id());
      if (batchQuantity != null && batchQuantity.signum() > 0) {
        return consumed
            .multiply(BigDecimal.valueOf(item.portions()))
            .divide(batchQuantity, DIVISION_CONTEXT);
      }
    }
    return convertByServing(consumed, item.unit(), config.serving());
  }

  /**
   * Convierte una cantidad a raciones con las equivalencias configuradas. KG↔G y L↔ML son exactos;
   * UNIT usa la equivalencia por grupo. Si falta la familia necesaria devuelve null.
   */
  static BigDecimal convertByServing(
      BigDecimal consumed, Unit unit, NutritionTargetConfig.Serving serving) {
    if (consumed == null || unit == null || serving == null) {
      return null;
    }
    return switch (unit) {
      case G -> divideIfPresent(consumed, serving.grams());
      case KG -> divideIfPresent(consumed.multiply(THOUSAND), serving.grams());
      case ML -> divideIfPresent(consumed, serving.milliliters());
      case L -> divideIfPresent(consumed.multiply(THOUSAND), serving.milliliters());
      case UNIT -> divideIfPresent(consumed, serving.units());
    };
  }

  private static BigDecimal divideIfPresent(BigDecimal numerator, BigDecimal divisor) {
    if (divisor == null || divisor.signum() <= 0) {
      return null;
    }
    return numerator.divide(divisor, DIVISION_CONTEXT);
  }

  private static NutritionBalanceStatus statusFor(
      NutritionWeek week, BigDecimal rations, BigDecimal target) {
    if (week.inProgress() && week.elapsedDays() < NutritionCalendar.EVALUATION_DAY) {
      return NutritionBalanceStatus.IN_PROGRESS;
    }
    int comparison = rations.compareTo(target);
    if (comparison < 0) {
      return NutritionBalanceStatus.LOW;
    }
    if (comparison > 0) {
      return NutritionBalanceStatus.HIGH;
    }
    return NutritionBalanceStatus.BALANCED;
  }

  private static BigDecimal normalize(BigDecimal value) {
    BigDecimal rounded = value.setScale(RATION_SCALE, RoundingMode.HALF_UP);
    if (rounded.signum() == 0) {
      return ZERO;
    }
    BigDecimal stripped = rounded.stripTrailingZeros();
    if (stripped.scale() < 0) {
      stripped = stripped.setScale(0);
    }
    return stripped;
  }
}
