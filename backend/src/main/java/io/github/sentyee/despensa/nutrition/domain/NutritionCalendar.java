package io.github.sentyee.despensa.nutrition.domain;

import io.github.sentyee.despensa.common.domain.InvalidNutritionPeriodException;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;

/**
 * Aritmética de calendario del periodo semanal. La semana es natural (lunes a domingo) en la fecha
 * local del hogar; los límites de días se calculan con {@link LocalDate}, nunca sumando
 * milisegundos, por lo que los cambios de hora y los años bisiestos no alteran la semana.
 */
public final class NutritionCalendar {

  public static final int MAX_LOOKBACK_WEEKS = 4;

  /** Viernes: primer día de la semana en curso en el que se evalúa el objetivo completo. */
  public static final int EVALUATION_DAY = 5;

  private NutritionCalendar() {}

  /**
   * Resuelve la semana solicitada. {@code requestedWeekStart} puede ser null (semana actual). Si no
   * es lunes, está en el futuro o es anterior a {@link #MAX_LOOKBACK_WEEKS} semanas, lanza {@link
   * InvalidNutritionPeriodException}.
   */
  public static NutritionWeek resolve(LocalDate today, LocalDate requestedWeekStart) {
    LocalDate currentWeekStart = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
    if (requestedWeekStart != null) {
      if (requestedWeekStart.getDayOfWeek() != DayOfWeek.MONDAY
          || requestedWeekStart.isAfter(currentWeekStart)
          || requestedWeekStart.isBefore(currentWeekStart.minusWeeks(MAX_LOOKBACK_WEEKS))) {
        throw new InvalidNutritionPeriodException();
      }
    }
    LocalDate weekStart = requestedWeekStart == null ? currentWeekStart : requestedWeekStart;
    boolean inProgress = weekStart.equals(currentWeekStart);
    int elapsedDays = inProgress ? today.getDayOfWeek().getValue() : 7;
    return new NutritionWeek(weekStart, weekStart.plusDays(6), inProgress, elapsedDays);
  }
}
