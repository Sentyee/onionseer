package io.github.sentyee.despensa.prices.service;

import io.github.sentyee.despensa.common.domain.InvalidPriceMonthException;
import io.github.sentyee.despensa.common.domain.InvalidPriceRangeException;
import io.github.sentyee.despensa.common.domain.ResourceNotFoundException;
import io.github.sentyee.despensa.common.service.DatabaseClock;
import io.github.sentyee.despensa.households.domain.Household;
import io.github.sentyee.despensa.households.service.HouseholdAccess;
import io.github.sentyee.despensa.prices.api.MonthlySpendingResponse;
import io.github.sentyee.despensa.prices.api.PriceComparisonResponse;
import io.github.sentyee.despensa.prices.api.PriceHistoryResponse;
import io.github.sentyee.despensa.prices.domain.MonthlySpendingResult;
import io.github.sentyee.despensa.prices.domain.PriceComparisonResult;
import io.github.sentyee.despensa.prices.domain.PriceHistoryResult;
import io.github.sentyee.despensa.prices.domain.PriceInsightObservation;
import io.github.sentyee.despensa.prices.domain.PriceInsightsCalculator;
import io.github.sentyee.despensa.prices.domain.PriceObservation;
import io.github.sentyee.despensa.prices.domain.PriceProductData;
import io.github.sentyee.despensa.prices.repository.PriceObservationRepository;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Consultas de solo lectura sobre las observaciones de precio creadas al confirmar tickets. La
 * pertenencia al hogar se comprueba aquí (hogar ajeno 404) y el producto debe existir en el hogar
 * (producto ajeno o inexistente 404).
 */
@Service
@Transactional(readOnly = true)
public class PriceInsightsService {

  private static final LocalDate MIN_DATE = LocalDate.of(1, 1, 1);
  private static final LocalDate MAX_DATE = LocalDate.of(9999, 12, 31);
  private static final Pattern MONTH_PATTERN = Pattern.compile("\\d{4}-\\d{2}");

  private final PriceObservationRepository repository;
  private final PriceProductPort productPort;
  private final PriceStorePort storePort;
  private final HouseholdAccess householdAccess;
  private final DatabaseClock clock;

  public PriceInsightsService(
      PriceObservationRepository repository,
      PriceProductPort productPort,
      PriceStorePort storePort,
      HouseholdAccess householdAccess,
      DatabaseClock clock) {
    this.repository = repository;
    this.productPort = productPort;
    this.storePort = storePort;
    this.householdAccess = householdAccess;
    this.clock = clock;
  }

  public PriceHistoryResponse getHistory(
      UUID householdId, UUID userId, UUID productId, String fromRaw, String toRaw) {
    householdAccess.requireMember(householdId, userId);
    DateRange range = parseRange(fromRaw, toRaw);
    PriceProductData product = requireProduct(householdId, productId);
    List<PriceObservation> observations =
        repository.findForProductBetween(
            householdId, productId, range.queryFrom(), range.queryTo());
    PriceHistoryResult result =
        PriceInsightsCalculator.history(
            productId,
            product,
            toData(observations),
            range.from(),
            range.to(),
            loadStoreNames(householdId, observations));
    return new PriceHistoryResponse(
        result.productId(),
        result.productName(),
        result.foodGroup(),
        result.from(),
        result.to(),
        result.observations().stream()
            .map(
                observation ->
                    new PriceHistoryResponse.Observation(
                        observation.receiptLineId(),
                        observation.storeId(),
                        observation.storeName(),
                        observation.observedOn(),
                        observation.unitPrice(),
                        observation.normalizedPrice(),
                        observation.baseUnit()))
            .toList());
  }

  public PriceComparisonResponse getComparison(
      UUID householdId, UUID userId, UUID productId, String fromRaw, String toRaw) {
    householdAccess.requireMember(householdId, userId);
    DateRange range = parseRange(fromRaw, toRaw);
    PriceProductData product = requireProduct(householdId, productId);
    List<PriceObservation> observations =
        repository.findForProductBetween(
            householdId, productId, range.queryFrom(), range.queryTo());
    PriceComparisonResult result =
        PriceInsightsCalculator.comparison(
            productId,
            product,
            toData(observations),
            range.from(),
            range.to(),
            loadStoreNames(householdId, observations));
    return new PriceComparisonResponse(
        result.productId(),
        result.productName(),
        result.foodGroup(),
        result.from(),
        result.to(),
        result.groups().stream()
            .map(
                group ->
                    new PriceComparisonResponse.BaseUnitGroup(
                        group.baseUnit(),
                        group.cheapestNormalizedPrice(),
                        group.stores().stream()
                            .map(
                                store ->
                                    new PriceComparisonResponse.StorePrice(
                                        store.storeId(),
                                        store.storeName(),
                                        store.latestNormalizedPrice(),
                                        store.latestUnitPrice(),
                                        store.latestObservedOn(),
                                        store.averageNormalizedPrice(),
                                        store.observationCount(),
                                        store.cheapest()))
                            .toList()))
            .toList());
  }

  public MonthlySpendingResponse getSpending(UUID householdId, UUID userId, String monthRaw) {
    Household household = householdAccess.requireMemberHousehold(householdId, userId);
    YearMonth month = parseMonth(monthRaw, household);
    LocalDate from = month.atDay(1);
    LocalDate to = month.atEndOfMonth();
    List<PriceObservation> observations = repository.findForHouseholdBetween(householdId, from, to);
    Set<UUID> productIds = new HashSet<>();
    for (PriceObservation observation : observations) {
      productIds.add(observation.getProductId());
    }
    Map<UUID, PriceProductData> products =
        productIds.isEmpty() ? Map.of() : productPort.loadProducts(householdId, productIds);
    MonthlySpendingResult result =
        PriceInsightsCalculator.spending(
            month, toData(observations), products, loadStoreNames(householdId, observations));
    return new MonthlySpendingResponse(
        result.month().toString(),
        result.from(),
        result.to(),
        result.total(),
        result.lineCount(),
        result.byStore().stream()
            .map(
                store ->
                    new MonthlySpendingResponse.StoreSpending(
                        store.storeId(), store.storeName(), store.total()))
            .toList(),
        result.byGroup().stream()
            .map(group -> new MonthlySpendingResponse.GroupSpending(group.group(), group.total()))
            .toList());
  }

  private PriceProductData requireProduct(UUID householdId, UUID productId) {
    Map<UUID, PriceProductData> products =
        productPort.loadProducts(householdId, List.of(productId));
    PriceProductData product = products.get(productId);
    if (product == null) {
      throw new ResourceNotFoundException();
    }
    return product;
  }

  private Map<UUID, String> loadStoreNames(
      UUID householdId, Collection<PriceObservation> observations) {
    Set<UUID> storeIds = new HashSet<>();
    for (PriceObservation observation : observations) {
      if (observation.getStoreId() != null) {
        storeIds.add(observation.getStoreId());
      }
    }
    if (storeIds.isEmpty()) {
      return Map.of();
    }
    return storePort.loadStoreNames(householdId, storeIds);
  }

  private static List<PriceInsightObservation> toData(List<PriceObservation> observations) {
    return observations.stream()
        .map(
            observation ->
                new PriceInsightObservation(
                    observation.getReceiptLineId(),
                    observation.getProductId(),
                    observation.getStoreId(),
                    observation.getObservedOn(),
                    observation.getUnitPrice(),
                    observation.getTotalPrice(),
                    observation.getNormalizedPrice(),
                    observation.getBaseUnit()))
        .toList();
  }

  private static DateRange parseRange(String fromRaw, String toRaw) {
    LocalDate from = parseDate(fromRaw);
    LocalDate to = parseDate(toRaw);
    if (from != null && to != null && from.isAfter(to)) {
      throw new InvalidPriceRangeException();
    }
    return new DateRange(from, to, from != null ? from : MIN_DATE, to != null ? to : MAX_DATE);
  }

  private static LocalDate parseDate(String raw) {
    if (raw == null || raw.isBlank()) {
      return null;
    }
    try {
      return LocalDate.parse(raw.trim());
    } catch (DateTimeParseException ex) {
      throw new InvalidPriceRangeException();
    }
  }

  private YearMonth parseMonth(String raw, Household household) {
    if (raw == null || raw.isBlank()) {
      ZoneId zone = resolveZone(household.getTimezone());
      return YearMonth.from(LocalDate.ofInstant(clock.now(), zone));
    }
    String trimmed = raw.trim();
    if (!MONTH_PATTERN.matcher(trimmed).matches()) {
      throw new InvalidPriceMonthException();
    }
    try {
      return YearMonth.parse(trimmed);
    } catch (DateTimeParseException ex) {
      throw new InvalidPriceMonthException();
    }
  }

  private static ZoneId resolveZone(String timezone) {
    try {
      return ZoneId.of(timezone);
    } catch (DateTimeException ex) {
      return ZoneId.of("UTC");
    }
  }

  private record DateRange(LocalDate from, LocalDate to, LocalDate queryFrom, LocalDate queryTo) {}
}
