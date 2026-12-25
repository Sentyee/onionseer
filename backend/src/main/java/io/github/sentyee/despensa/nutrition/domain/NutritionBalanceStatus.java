package io.github.sentyee.despensa.nutrition.domain;

/** Estado de un grupo frente a su objetivo semanal completo. */
public enum NutritionBalanceStatus {
  /** Semana en curso de lunes a jueves: no se avisa de déficit todavía. */
  IN_PROGRESS,
  LOW,
  BALANCED,
  HIGH
}
