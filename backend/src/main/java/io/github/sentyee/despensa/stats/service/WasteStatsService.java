package io.github.sentyee.despensa.stats.service;

import io.github.sentyee.despensa.common.domain.InvalidStatsRangeException;
import io.github.sentyee.despensa.common.service.DatabaseClock;
import io.github.sentyee.despensa.households.domain.Household;
import io.github.sentyee.despensa.households.service.HouseholdAccess;
import io.github.sentyee.despensa.stats.api.WasteStatsResponse;
import io.github.sentyee.despensa.stats.domain.WasteInventoryData;
import io.github.sentyee.despensa.stats.domain.WasteItemRecord;
import io.github.sentyee.despensa.stats.domain.WastePriceObservation;
import io.github.sentyee.despensa.stats.domain.WasteStatsCalculator;
import io.github.sentyee.despensa.stats.domain.WasteStatsResult;
import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Orquesta las estadísticas de desperdicio del hogar: valida rango y pertenencia, carga inventario
 * y precios por puertos propios y delega el cálculo en {@link WasteStatsCalculator}. Sin filtros ni
 * parámetros usa el mes natural actual en la zona horaria del hogar.
 */
@Service
@Transactional(readOnly = true)
public class WasteStatsService {

  private static final long MAX_RANGE_DAYS = 366;

  private final WasteInventoryPort inventoryPort;
  private final WastePricePort pricePort;
  private final HouseholdAccess householdAccess;
  private final DatabaseClock clock;

  public WasteStatsService(
      WasteInventoryPort inventoryPort,
      WastePricePort pricePort,
      HouseholdAccess householdAccess,
      DatabaseClock clock) {
    this.inventoryPort = inventoryPort;
    this.pricePort = pricePort;
    this.householdAccess = householdAccess;
    this.clock = clock;
  }

  public WasteStatsResponse getWaste(UUID householdId, UUID userId, String fromRaw, String toRaw) {
    Household household = householdAccess.requireMemberHousehold(householdId, userId);
    DateRange range = resolveRange(household, fromRaw, toRaw);
    WasteInventoryData inventory =
        inventoryPort.load(householdId, range.fromInclusive(), range.toExclusive());
    Set<UUID> productIds = new HashSet<>();
    for (WasteItemRecord item : inventory.items().values()) {
      if (item.productId() != null) {
        productIds.add(item.productId());
      }
    }
    List<WastePriceObservation> observations =
        productIds.isEmpty()
            ? List.of()
            : pricePort.loadObservations(householdId, productIds, range.to());
    WasteStatsResult result =
        WasteStatsCalculator.calculate(range.from(), range.to(), inventory, observations);
    return toResponse(result);
  }

  private DateRange resolveRange(Household household, String fromRaw, String toRaw) {
    ZoneId zone = resolveZone(household.getTimezone());
    boolean missingFrom = fromRaw == null || fromRaw.isBlank();
    boolean missingTo = toRaw == null || toRaw.isBlank();
    LocalDate from;
    LocalDate to;
    if (missingFrom && missingTo) {
      YearMonth month = YearMonth.from(LocalDate.ofInstant(clock.now(), zone));
      from = month.atDay(1);
      to = month.atEndOfMonth();
    } else if (missingFrom || missingTo) {
      throw new InvalidStatsRangeException();
    } else {
      from = parseDate(fromRaw);
      to = parseDate(toRaw);
      if (from.isAfter(to)) {
        throw new InvalidStatsRangeException();
      }
      long days = ChronoUnit.DAYS.between(from, to) + 1;
      if (days > MAX_RANGE_DAYS) {
        throw new InvalidStatsRangeException();
      }
    }
    try {
      Instant fromInclusive = from.atStartOfDay(zone).toInstant();
      Instant toExclusive = to.plusDays(1).atStartOfDay(zone).toInstant();
      return new DateRange(from, to, fromInclusive, toExclusive);
    } catch (DateTimeException ex) {
      throw new InvalidStatsRangeException();
    }
  }

  private static LocalDate parseDate(String raw) {
    try {
      return LocalDate.parse(raw.trim());
    } catch (DateTimeParseException ex) {
      throw new InvalidStatsRangeException();
    }
  }

  private static ZoneId resolveZone(String timezone) {
    try {
      return ZoneId.of(timezone);
    } catch (DateTimeException ex) {
      return ZoneId.of("UTC");
    }
  }

  private static WasteStatsResponse toResponse(WasteStatsResult result) {
    WasteStatsResult.EstimatedValue estimated = result.estimatedValue();
    return new WasteStatsResponse(
        result.from(),
        result.to(),
        result.consumedMovements(),
        result.discardedMovements(),
        result.byUnit().stream()
            .map(
                unit ->
                    new WasteStatsResponse.UnitQuantity(
                        unit.unit().name(), unit.consumedQuantity(), unit.discardedQuantity()))
            .toList(),
        new WasteStatsResponse.EstimatedValue(
            estimated.consumed(),
            estimated.discarded(),
            estimated.wasteRate(),
            estimated.unpricedConsumedMovements(),
            estimated.unpricedDiscardedMovements()),
        result.byGroup().stream()
            .map(
                group ->
                    new WasteStatsResponse.GroupBreakdown(
                        group.group(),
                        group.consumedMovements(),
                        group.discardedMovements(),
                        group.consumedValue(),
                        group.discardedValue()))
            .toList(),
        result.topDiscarded().stream()
            .map(
                row ->
                    new WasteStatsResponse.TopDiscarded(
                        row.productId(),
                        row.name(),
                        row.group(),
                        row.unit().name(),
                        row.discardedQuantity(),
                        row.estimatedValue()))
            .toList());
  }

  private record DateRange(
      LocalDate from, LocalDate to, Instant fromInclusive, Instant toExclusive) {}
}
