package io.github.sentyee.despensa.nutrition.domain;

import java.time.LocalDate;

/** Semana natural lunes-domingo resuelta en el calendario local del hogar. */
public record NutritionWeek(
    LocalDate weekStart, LocalDate weekEnd, boolean inProgress, int elapsedDays) {}
