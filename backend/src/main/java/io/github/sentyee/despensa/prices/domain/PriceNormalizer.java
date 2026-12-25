package io.github.sentyee.despensa.prices.domain;

import io.github.sentyee.despensa.inventory.domain.Unit;
import java.math.BigDecimal;
import java.math.RoundingMode;

/**
 * Normaliza el precio de una línea a una unidad base comparable.
 *
 * <p>{@code UNIT -> UNIT}; {@code G/KG -> KG}; {@code ML/L -> L}. El precio normalizado es el
 * importe total de la línea dividido por la cantidad expresada en la unidad base, con redondeo
 * {@code HALF_UP} a 4 decimales. Es Java puro y determinista.
 */
public final class PriceNormalizer {

  private static final BigDecimal THOUSAND = BigDecimal.valueOf(1000);
  private static final int NORMALIZED_SCALE = 4;

  private PriceNormalizer() {}

  public static PriceNormalization normalize(
      BigDecimal quantity, Unit unit, BigDecimal totalPrice) {
    if (quantity == null || quantity.compareTo(BigDecimal.ZERO) <= 0) {
      throw new IllegalArgumentException("quantity must be positive");
    }
    if (totalPrice == null || totalPrice.compareTo(BigDecimal.ZERO) < 0) {
      throw new IllegalArgumentException("totalPrice must not be negative");
    }
    if (unit == null) {
      throw new IllegalArgumentException("unit is required");
    }
    BigDecimal baseQuantity;
    PriceBaseUnit baseUnit;
    switch (unit) {
      case UNIT -> {
        baseQuantity = quantity;
        baseUnit = PriceBaseUnit.UNIT;
      }
      case G -> {
        baseQuantity = quantity.divide(THOUSAND);
        baseUnit = PriceBaseUnit.KG;
      }
      case KG -> {
        baseQuantity = quantity;
        baseUnit = PriceBaseUnit.KG;
      }
      case ML -> {
        baseQuantity = quantity.divide(THOUSAND);
        baseUnit = PriceBaseUnit.L;
      }
      case L -> {
        baseQuantity = quantity;
        baseUnit = PriceBaseUnit.L;
      }
      default -> throw new IllegalArgumentException("unsupported unit");
    }
    BigDecimal normalized = totalPrice.divide(baseQuantity, NORMALIZED_SCALE, RoundingMode.HALF_UP);
    return new PriceNormalization(baseUnit, normalized);
  }
}
