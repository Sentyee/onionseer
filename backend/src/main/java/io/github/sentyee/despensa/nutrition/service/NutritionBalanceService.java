package io.github.sentyee.despensa.nutrition.service;

import io.github.sentyee.despensa.common.domain.InvalidNutritionPeriodException;
import io.github.sentyee.despensa.common.service.DatabaseClock;
import io.github.sentyee.despensa.households.domain.Household;
import io.github.sentyee.despensa.households.service.HouseholdAccess;
import io.github.sentyee.despensa.nutrition.api.NutritionBalanceResponse;
import io.github.sentyee.despensa.nutrition.api.NutritionBalanceResponse.GroupBalance;
import io.github.sentyee.despensa.nutrition.domain.NutritionBalanceCalculator;
import io.github.sentyee.despensa.nutrition.domain.NutritionBalanceResult;
import io.github.sentyee.despensa.nutrition.domain.NutritionCalendar;
import io.github.sentyee.despensa.nutrition.domain.NutritionLedgerData;
import io.github.sentyee.despensa.nutrition.domain.NutritionWeek;
import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Calcula el equilibrio semanal del hogar en su zona horaria. La semana en curso no avisa de
 * déficit hasta el viernes; las anteriores se evalúan completas frente al objetivo semanal sin
 * prorratear. El cálculo de reglas vive en {@link NutritionBalanceCalculator} (puro).
 */
@Service
@Transactional(readOnly = true)
public class NutritionBalanceService {

  private final NutritionService nutritionService;
  private final HouseholdAccess householdAccess;
  private final DatabaseClock clock;
  private final NutritionLedgerPort ledgerPort;

  public NutritionBalanceService(
      NutritionService nutritionService,
      HouseholdAccess householdAccess,
      DatabaseClock clock,
      NutritionLedgerPort ledgerPort) {
    this.nutritionService = nutritionService;
    this.householdAccess = householdAccess;
    this.clock = clock;
    this.ledgerPort = ledgerPort;
  }

  public NutritionBalanceResponse getBalance(UUID householdId, UUID userId, String weekStartRaw) {
    return toResponse(calculate(householdId, userId, weekStartRaw));
  }

  /** Resultado puro del equilibrio semanal para un miembro del hogar (cualquier semana válida). */
  public NutritionBalanceResult calculate(UUID householdId, UUID userId, String weekStartRaw) {
    Household household = householdAccess.requireMemberHousehold(householdId, userId);
    ZoneId zone = resolveZone(household.getTimezone());
    Instant now = clock.now();
    LocalDate today = LocalDate.ofInstant(now, zone);
    LocalDate requestedWeekStart = parseWeekStart(weekStartRaw);
    NutritionWeek week = NutritionCalendar.resolve(today, requestedWeekStart);

    Instant fromInclusive = week.weekStart().atStartOfDay(zone).toInstant();
    Instant toExclusive = week.weekEnd().plusDays(1).atStartOfDay(zone).toInstant();
    NutritionLedgerData ledger = ledgerPort.load(householdId, fromInclusive, toExclusive);
    return NutritionBalanceCalculator.calculate(
        householdId, nutritionService.getGroupTargets(), week, zone, ledger);
  }

  private static ZoneId resolveZone(String timezone) {
    try {
      return ZoneId.of(timezone);
    } catch (DateTimeException ex) {
      return ZoneId.of("UTC");
    }
  }

  private static LocalDate parseWeekStart(String raw) {
    if (raw == null || raw.isBlank()) {
      return null;
    }
    try {
      return LocalDate.parse(raw.trim());
    } catch (DateTimeParseException ex) {
      throw new InvalidNutritionPeriodException();
    }
  }

  private static NutritionBalanceResponse toResponse(NutritionBalanceResult result) {
    return new NutritionBalanceResponse(
        result.weekStart(),
        result.weekEnd(),
        result.inProgress(),
        result.elapsedDays(),
        result.groups().stream()
            .map(
                group ->
                    new GroupBalance(
                        group.group(), group.rations(), group.targetRations(), group.status()))
            .toList(),
        result.unclassifiedRations());
  }
}
