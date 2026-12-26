package io.github.sentyee.despensa.stats.domain;

import io.github.sentyee.despensa.catalog.domain.FoodGroups;
import io.github.sentyee.despensa.inventory.domain.MovementType;
import io.github.sentyee.despensa.inventory.domain.Unit;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Calculador puro de estadísticas de desperdicio. Solo consideran movimientos {@code CONSUME} y
 * {@code DISCARD}; las cantidades se agregan por unidad y grupo en orden canónico y el valor se
 * estima por movimiento con la última observación aplicable del propio hogar (mayor fecha y, en
 * empate, menor {@code receiptLineId}), redondeando cada movimiento y los indicadores con {@code
 * HALF_UP}.
 */
public final class WasteStatsCalculator {

  private static final List<Unit> UNIT_ORDER = List.of(Unit.G, Unit.KG, Unit.ML, Unit.L, Unit.UNIT);
  private static final BigDecimal THOUSAND = BigDecimal.valueOf(1000);
  private static final int QUANTITY_SCALE = 3;
  private static final int MONEY_SCALE = 2;
  private static final int RATE_SCALE = 4;
  private static final int TOP_LIMIT = 5;

  private WasteStatsCalculator() {}

  public static WasteStatsResult calculate(
      LocalDate from,
      LocalDate to,
      WasteInventoryData inventory,
      List<WastePriceObservation> observations) {
    WasteInventoryData data = inventory == null ? WasteInventoryData.empty() : inventory;
    Map<PriceKey, WastePriceObservation> bestPrices = selectPrices(observations, to);

    int consumedMovements = 0;
    int discardedMovements = 0;
    int unpricedConsumedMovements = 0;
    int unpricedDiscardedMovements = 0;
    BigDecimal consumedValue = moneyZero();
    BigDecimal discardedValue = moneyZero();

    Map<Unit, QuantityAccumulator> byUnit = new HashMap<>();
    Map<String, GroupAccumulator> byGroup = new HashMap<>();
    Map<TopKey, TopAccumulator> topDiscarded = new HashMap<>();

    for (WasteMovementRecord movement : data.movements()) {
      if (movement == null || movement.type() == null || movement.quantityDelta() == null) {
        continue;
      }
      if (movement.type() != MovementType.CONSUME && movement.type() != MovementType.DISCARD) {
        continue;
      }
      WasteItemRecord item = movement.itemId() == null ? null : data.items().get(movement.itemId());
      if (item == null || item.unit() == null) {
        continue;
      }

      boolean consumed = movement.type() == MovementType.CONSUME;
      Unit unit = item.unit();
      BigDecimal quantity = movement.quantityDelta().abs();
      ResolvedProduct resolved = resolveProduct(item, data.products(), data.catalogGroups());

      byUnit.computeIfAbsent(unit, key -> new QuantityAccumulator()).add(quantity, consumed);
      GroupAccumulator groupAccumulator =
          byGroup.computeIfAbsent(resolved.group(), key -> new GroupAccumulator());
      groupAccumulator.addMovement(consumed);
      if (consumed) {
        consumedMovements++;
      } else {
        discardedMovements++;
      }

      BigDecimal value = movementValue(resolved.productId(), unit, quantity, bestPrices);
      if (value != null) {
        if (consumed) {
          consumedValue = consumedValue.add(value);
          groupAccumulator.addConsumedValue(value);
        } else {
          discardedValue = discardedValue.add(value);
          groupAccumulator.addDiscardedValue(value);
        }
      } else if (consumed) {
        unpricedConsumedMovements++;
      } else {
        unpricedDiscardedMovements++;
      }

      if (!consumed) {
        TopKey key = new TopKey(resolved.productId(), unit);
        topDiscarded
            .computeIfAbsent(key, ignored -> new TopAccumulator(resolved, unit))
            .add(quantity, value);
      }
    }

    List<WasteStatsResult.UnitQuantity> units = new ArrayList<>();
    for (Unit unit : UNIT_ORDER) {
      QuantityAccumulator accumulator = byUnit.get(unit);
      if (accumulator != null) {
        units.add(
            new WasteStatsResult.UnitQuantity(
                unit,
                scale(accumulator.consumedQuantity, QUANTITY_SCALE),
                scale(accumulator.discardedQuantity, QUANTITY_SCALE)));
      }
    }

    List<WasteStatsResult.GroupBreakdown> groups =
        byGroup.entrySet().stream()
            .sorted(
                Map.Entry.comparingByKey(
                    Comparator.comparingInt(WasteGroups::orderOf).thenComparing(key -> key)))
            .map(
                entry -> {
                  GroupAccumulator accumulator = entry.getValue();
                  return new WasteStatsResult.GroupBreakdown(
                      entry.getKey(),
                      accumulator.consumedMovements,
                      accumulator.discardedMovements,
                      scale(accumulator.consumedValue, MONEY_SCALE),
                      scale(accumulator.discardedValue, MONEY_SCALE));
                })
            .toList();

    List<WasteStatsResult.TopDiscarded> top =
        topDiscarded.values().stream()
            .sorted(TOP_COMPARATOR)
            .limit(TOP_LIMIT)
            .map(
                accumulator ->
                    new WasteStatsResult.TopDiscarded(
                        accumulator.resolved.productId(),
                        accumulator.resolved.name(),
                        accumulator.resolved.group(),
                        accumulator.unit,
                        scale(accumulator.quantity, QUANTITY_SCALE),
                        accumulator.priced ? scale(accumulator.value, MONEY_SCALE) : null))
            .toList();

    BigDecimal totalValue = consumedValue.add(discardedValue);
    BigDecimal wasteRate =
        totalValue.signum() == 0
            ? null
            : discardedValue.divide(totalValue, RATE_SCALE, RoundingMode.HALF_UP);

    WasteStatsResult.EstimatedValue estimatedValue =
        new WasteStatsResult.EstimatedValue(
            scale(consumedValue, MONEY_SCALE),
            scale(discardedValue, MONEY_SCALE),
            wasteRate,
            unpricedConsumedMovements,
            unpricedDiscardedMovements);

    return new WasteStatsResult(
        from, to, consumedMovements, discardedMovements, units, estimatedValue, groups, top);
  }

  private static Map<PriceKey, WastePriceObservation> selectPrices(
      List<WastePriceObservation> observations, LocalDate to) {
    Map<PriceKey, WastePriceObservation> best = new HashMap<>();
    if (observations == null) {
      return best;
    }
    for (WastePriceObservation observation : observations) {
      if (observation == null
          || observation.productId() == null
          || observation.baseUnit() == null
          || observation.observedOn() == null
          || observation.normalizedPrice() == null) {
        continue;
      }
      if (to != null && observation.observedOn().isAfter(to)) {
        continue;
      }
      PriceKey key = new PriceKey(observation.productId(), observation.baseUnit());
      WastePriceObservation current = best.get(key);
      if (current == null || isNewerOrEarlierLine(observation, current)) {
        best.put(key, observation);
      }
    }
    return best;
  }

  private static boolean isNewerOrEarlierLine(
      WastePriceObservation candidate, WastePriceObservation current) {
    int byDate = candidate.observedOn().compareTo(current.observedOn());
    if (byDate != 0) {
      return byDate > 0;
    }
    return compareNullableUuid(candidate.receiptLineId(), current.receiptLineId()) < 0;
  }

  private static BigDecimal movementValue(
      UUID productId,
      Unit unit,
      BigDecimal quantity,
      Map<PriceKey, WastePriceObservation> bestPrices) {
    if (productId == null) {
      return null;
    }
    WastePriceObservation price = bestPrices.get(new PriceKey(productId, baseUnitOf(unit)));
    if (price == null) {
      return null;
    }
    BigDecimal baseQuantity =
        unit == Unit.G || unit == Unit.ML ? quantity.divide(THOUSAND) : quantity;
    return baseQuantity
        .multiply(price.normalizedPrice())
        .setScale(MONEY_SCALE, RoundingMode.HALF_UP);
  }

  private static WasteBaseUnit baseUnitOf(Unit unit) {
    return switch (unit) {
      case G, KG -> WasteBaseUnit.KG;
      case ML, L -> WasteBaseUnit.L;
      case UNIT -> WasteBaseUnit.UNIT;
    };
  }

  private static ResolvedProduct resolveProduct(
      WasteItemRecord item,
      Map<UUID, WasteProductRecord> products,
      Map<UUID, String> catalogGroups) {
    if (item.productId() == null) {
      return new ResolvedProduct(null, null, FoodGroups.PLATO_PREPARADO);
    }
    WasteProductRecord product = products.get(item.productId());
    if (product == null) {
      return new ResolvedProduct(null, null, WasteGroups.SIN_CLASIFICAR);
    }
    String group = null;
    if (product.catalogFoodId() != null) {
      String catalogGroup = catalogGroups.get(product.catalogFoodId());
      if (FoodGroups.isValid(catalogGroup)) {
        group = catalogGroup;
      }
    }
    if (group == null) {
      group =
          FoodGroups.isValid(product.foodGroup())
              ? product.foodGroup()
              : WasteGroups.SIN_CLASIFICAR;
    }
    return new ResolvedProduct(product.id(), product.name(), group);
  }

  private static int compareNullableString(String left, String right) {
    if (left == null && right == null) {
      return 0;
    }
    if (left == null) {
      return 1;
    }
    if (right == null) {
      return -1;
    }
    return left.compareTo(right);
  }

  private static int compareNullableUuid(UUID left, UUID right) {
    if (left == null && right == null) {
      return 0;
    }
    if (left == null) {
      return 1;
    }
    if (right == null) {
      return -1;
    }
    return left.toString().compareTo(right.toString());
  }

  private static BigDecimal scale(BigDecimal value, int scale) {
    return value.setScale(scale, RoundingMode.HALF_UP);
  }

  private static BigDecimal moneyZero() {
    return BigDecimal.ZERO.setScale(MONEY_SCALE);
  }

  private static final Comparator<TopAccumulator> TOP_COMPARATOR =
      (left, right) -> {
        if (left.priced != right.priced) {
          return left.priced ? -1 : 1;
        }
        int primary =
            left.priced
                ? right.value.compareTo(left.value)
                : right.quantity.compareTo(left.quantity);
        if (primary != 0) {
          return primary;
        }
        int byGroup =
            Integer.compare(
                WasteGroups.orderOf(left.resolved.group()),
                WasteGroups.orderOf(right.resolved.group()));
        if (byGroup != 0) {
          return byGroup;
        }
        int byName = compareNullableString(left.resolved.name(), right.resolved.name());
        if (byName != 0) {
          return byName;
        }
        int byProduct = compareNullableUuid(left.resolved.productId(), right.resolved.productId());
        if (byProduct != 0) {
          return byProduct;
        }
        return Integer.compare(UNIT_ORDER.indexOf(left.unit), UNIT_ORDER.indexOf(right.unit));
      };

  private record PriceKey(UUID productId, WasteBaseUnit baseUnit) {}

  private record TopKey(UUID productId, Unit unit) {}

  private record ResolvedProduct(UUID productId, String name, String group) {}

  private static final class QuantityAccumulator {

    private BigDecimal consumedQuantity = BigDecimal.ZERO;
    private BigDecimal discardedQuantity = BigDecimal.ZERO;

    private void add(BigDecimal quantity, boolean consumed) {
      if (consumed) {
        consumedQuantity = consumedQuantity.add(quantity);
      } else {
        discardedQuantity = discardedQuantity.add(quantity);
      }
    }
  }

  private static final class GroupAccumulator {

    private int consumedMovements;
    private int discardedMovements;
    private BigDecimal consumedValue = moneyZero();
    private BigDecimal discardedValue = moneyZero();

    private void addMovement(boolean consumed) {
      if (consumed) {
        consumedMovements++;
      } else {
        discardedMovements++;
      }
    }

    private void addConsumedValue(BigDecimal value) {
      consumedValue = consumedValue.add(value);
    }

    private void addDiscardedValue(BigDecimal value) {
      discardedValue = discardedValue.add(value);
    }
  }

  private static final class TopAccumulator {

    private final ResolvedProduct resolved;
    private final Unit unit;
    private BigDecimal quantity = BigDecimal.ZERO;
    private BigDecimal value = moneyZero();
    private boolean priced;

    private TopAccumulator(ResolvedProduct resolved, Unit unit) {
      this.resolved = resolved;
      this.unit = unit;
    }

    private void add(BigDecimal addedQuantity, BigDecimal addedValue) {
      quantity = quantity.add(addedQuantity);
      if (addedValue != null) {
        value = value.add(addedValue);
        priced = true;
      }
    }
  }
}
