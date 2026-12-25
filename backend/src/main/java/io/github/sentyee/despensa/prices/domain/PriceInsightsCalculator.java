package io.github.sentyee.despensa.prices.domain;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Calculadores puros de historial, comparador por tienda y gasto mensual. Las observaciones ya
 * están normalizadas a una unidad base comparable; aquí solo se agrupan, ordenan y redondean con
 * {@code HALF_UP} (4 decimales para precios normalizados/medios y 2 para importes).
 */
public final class PriceInsightsCalculator {

  private static final List<PriceBaseUnit> BASE_UNIT_ORDER =
      List.of(PriceBaseUnit.KG, PriceBaseUnit.L, PriceBaseUnit.UNIT);
  private static final int PRICE_SCALE = 4;
  private static final int MONEY_SCALE = 2;

  private PriceInsightsCalculator() {}

  public static PriceHistoryResult history(
      UUID productId,
      PriceProductData product,
      List<PriceInsightObservation> observations,
      LocalDate from,
      LocalDate to,
      Map<UUID, String> storeNames) {
    List<PriceInsightObservation> filtered = filterRange(observations, from, to);
    filtered.sort(
        Comparator.comparing(PriceInsightObservation::observedOn)
            .reversed()
            .thenComparing(
                PriceInsightObservation::receiptLineId,
                Comparator.nullsFirst(Comparator.naturalOrder())));
    List<PriceHistoryResult.Observation> entries =
        filtered.stream()
            .map(
                observation ->
                    new PriceHistoryResult.Observation(
                        observation.receiptLineId(),
                        observation.storeId(),
                        storeName(storeNames, observation.storeId()),
                        observation.observedOn(),
                        scale(observation.unitPrice(), MONEY_SCALE),
                        scale(observation.normalizedPrice(), PRICE_SCALE),
                        observation.baseUnit()))
            .toList();
    return new PriceHistoryResult(
        productId, product.name(), PriceGroups.normalize(product.foodGroup()), from, to, entries);
  }

  public static PriceComparisonResult comparison(
      UUID productId,
      PriceProductData product,
      List<PriceInsightObservation> observations,
      LocalDate from,
      LocalDate to,
      Map<UUID, String> storeNames) {
    List<PriceInsightObservation> filtered = filterRange(observations, from, to);
    Map<PriceBaseUnit, Map<UUID, List<PriceInsightObservation>>> byUnit = new HashMap<>();
    for (PriceInsightObservation observation : filtered) {
      if (observation.baseUnit() == null) {
        continue;
      }
      byUnit
          .computeIfAbsent(observation.baseUnit(), key -> new HashMap<>())
          .computeIfAbsent(observation.storeId(), key -> new ArrayList<>())
          .add(observation);
    }

    List<PriceComparisonResult.BaseUnitGroup> groups = new ArrayList<>();
    for (PriceBaseUnit baseUnit : BASE_UNIT_ORDER) {
      Map<UUID, List<PriceInsightObservation>> byStore = byUnit.get(baseUnit);
      if (byStore == null || byStore.isEmpty()) {
        continue;
      }
      List<StoreAccumulator> accumulators = new ArrayList<>();
      for (Map.Entry<UUID, List<PriceInsightObservation>> entry : byStore.entrySet()) {
        List<PriceInsightObservation> storeObservations = entry.getValue();
        LocalDate latestDate =
            storeObservations.stream()
                .map(PriceInsightObservation::observedOn)
                .max(Comparator.naturalOrder())
                .orElseThrow();
        PriceInsightObservation latest =
            storeObservations.stream()
                .filter(observation -> observedOnEquals(observation, latestDate))
                .min(
                    Comparator.comparing(
                        PriceInsightObservation::receiptLineId,
                        Comparator.nullsFirst(Comparator.naturalOrder())))
                .orElseThrow();
        BigDecimal normalizedSum = BigDecimal.ZERO;
        for (PriceInsightObservation observation : storeObservations) {
          normalizedSum = normalizedSum.add(observation.normalizedPrice());
        }
        BigDecimal average =
            normalizedSum.divide(
                BigDecimal.valueOf(storeObservations.size()), PRICE_SCALE, RoundingMode.HALF_UP);
        accumulators.add(
            new StoreAccumulator(
                entry.getKey(),
                storeName(storeNames, entry.getKey()),
                scale(latest.normalizedPrice(), PRICE_SCALE),
                scale(latest.unitPrice(), MONEY_SCALE),
                latest.observedOn(),
                average,
                storeObservations.size()));
      }
      BigDecimal cheapestNormalizedPrice =
          accumulators.stream()
              .map(StoreAccumulator::latestNormalizedPrice)
              .min(Comparator.naturalOrder())
              .orElseThrow();
      List<PriceComparisonResult.StorePrice> stores =
          accumulators.stream()
              .sorted(
                  Comparator.comparing(StoreAccumulator::latestNormalizedPrice)
                      .thenComparing(StoreAccumulator::averageNormalizedPrice)
                      .thenComparing(StoreAccumulator::storeId))
              .map(
                  accumulator ->
                      new PriceComparisonResult.StorePrice(
                          accumulator.storeId(),
                          accumulator.storeName(),
                          accumulator.latestNormalizedPrice(),
                          accumulator.latestUnitPrice(),
                          accumulator.latestObservedOn(),
                          accumulator.averageNormalizedPrice(),
                          accumulator.observationCount(),
                          accumulator.latestNormalizedPrice().compareTo(cheapestNormalizedPrice)
                              == 0))
              .toList();
      groups.add(
          new PriceComparisonResult.BaseUnitGroup(baseUnit, cheapestNormalizedPrice, stores));
    }

    return new PriceComparisonResult(
        productId,
        product.name(),
        PriceGroups.normalize(product.foodGroup()),
        from,
        to,
        List.copyOf(groups));
  }

  public static MonthlySpendingResult spending(
      YearMonth month,
      List<PriceInsightObservation> observations,
      Map<UUID, PriceProductData> products,
      Map<UUID, String> storeNames) {
    LocalDate from = month.atDay(1);
    LocalDate to = month.atEndOfMonth();
    List<PriceInsightObservation> filtered = filterRange(observations, from, to);

    BigDecimal total = BigDecimal.ZERO;
    Map<UUID, BigDecimal> storeTotals = new HashMap<>();
    Map<String, BigDecimal> groupTotals = new HashMap<>();
    for (PriceInsightObservation observation : filtered) {
      BigDecimal amount = scale(observation.totalPrice(), MONEY_SCALE);
      total = total.add(amount);
      storeTotals.merge(observation.storeId(), amount, BigDecimal::add);
      PriceProductData product = products == null ? null : products.get(observation.productId());
      String group =
          product == null ? PriceGroups.SIN_CLASIFICAR : PriceGroups.normalize(product.foodGroup());
      groupTotals.merge(group, amount, BigDecimal::add);
    }

    List<MonthlySpendingResult.StoreTotal> byStore =
        storeTotals.entrySet().stream()
            .filter(entry -> entry.getValue().signum() > 0)
            .map(
                entry ->
                    new MonthlySpendingResult.StoreTotal(
                        entry.getKey(),
                        storeName(storeNames, entry.getKey()),
                        scale(entry.getValue(), MONEY_SCALE)))
            .sorted(
                Comparator.comparing(MonthlySpendingResult.StoreTotal::total)
                    .reversed()
                    .thenComparing(MonthlySpendingResult.StoreTotal::storeId))
            .toList();

    List<MonthlySpendingResult.GroupTotal> byGroup =
        groupTotals.entrySet().stream()
            .filter(entry -> entry.getValue().signum() > 0)
            .map(
                entry ->
                    new MonthlySpendingResult.GroupTotal(
                        entry.getKey(), scale(entry.getValue(), MONEY_SCALE)))
            .sorted(
                Comparator.comparingInt(
                        (MonthlySpendingResult.GroupTotal groupTotal) ->
                            PriceGroups.orderOf(groupTotal.group()))
                    .thenComparing(MonthlySpendingResult.GroupTotal::group))
            .toList();

    return new MonthlySpendingResult(
        month, from, to, scale(total, MONEY_SCALE), filtered.size(), byStore, byGroup);
  }

  private static List<PriceInsightObservation> filterRange(
      List<PriceInsightObservation> observations, LocalDate from, LocalDate to) {
    List<PriceInsightObservation> filtered = new ArrayList<>();
    if (observations == null) {
      return filtered;
    }
    for (PriceInsightObservation observation : observations) {
      if (observation == null || observation.observedOn() == null) {
        continue;
      }
      if (from != null && observation.observedOn().isBefore(from)) {
        continue;
      }
      if (to != null && observation.observedOn().isAfter(to)) {
        continue;
      }
      filtered.add(observation);
    }
    return filtered;
  }

  private static boolean observedOnEquals(
      PriceInsightObservation observation, LocalDate latestDate) {
    return observation.observedOn().equals(latestDate);
  }

  private static String storeName(Map<UUID, String> storeNames, UUID storeId) {
    if (storeNames == null || storeId == null) {
      return "";
    }
    return storeNames.getOrDefault(storeId, "");
  }

  private static BigDecimal scale(BigDecimal value, int scale) {
    return value.setScale(scale, RoundingMode.HALF_UP);
  }

  private record StoreAccumulator(
      UUID storeId,
      String storeName,
      BigDecimal latestNormalizedPrice,
      BigDecimal latestUnitPrice,
      LocalDate latestObservedOn,
      BigDecimal averageNormalizedPrice,
      int observationCount) {}
}
