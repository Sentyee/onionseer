import type { Unit } from '@/src/features/inventory/domain/types';
import type { PriceBaseUnit } from './types';

/**
 * Normalización exacta de una línea de ticket con aritmética entera.
 *
 * El backend usa BigDecimal con escala 4 y HALF_UP; aquí el precio normalizado
 * se representa como un BigInt escalado a 4 decimales. La unidad base sigue la
 * misma regla: UNIT→UNIT, G/KG→KG y ML/L→L.
 */

export interface PriceLineInput {
  quantityMilli: number;
  unit: Unit;
  totalPriceCents: number;
  /** Precio unitario impreso; si falta se deriva del total y la cantidad. */
  unitPriceCents: number | null;
}

export interface NormalizedPriceLine {
  baseUnit: PriceBaseUnit;
  normalizedPriceScaled4: bigint;
  unitPriceCents: number;
}

/** División entera con redondeo HALF_UP (alejándose de cero en empates). */
export function divideHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) {
    throw new RangeError('No se puede dividir entre cero');
  }
  const negative = numerator < 0n !== denominator < 0n;
  const absoluteNumerator = numerator < 0n ? -numerator : numerator;
  const absoluteDenominator = denominator < 0n ? -denominator : denominator;
  let quotient = absoluteNumerator / absoluteDenominator;
  const remainder = absoluteNumerator % absoluteDenominator;
  if (remainder * 2n >= absoluteDenominator) {
    quotient += 1n;
  }
  return negative ? -quotient : quotient;
}

function baseUnitAndMultiplier(unit: Unit): { baseUnit: PriceBaseUnit; multiplier: bigint } {
  switch (unit) {
    case 'UNIT':
      return { baseUnit: 'UNIT', multiplier: 100_000n };
    case 'G':
      return { baseUnit: 'KG', multiplier: 100_000_000n };
    case 'KG':
      return { baseUnit: 'KG', multiplier: 100_000n };
    case 'ML':
      return { baseUnit: 'L', multiplier: 100_000_000n };
    case 'L':
      return { baseUnit: 'L', multiplier: 100_000n };
    default:
      throw new RangeError('Unidad de línea no soportada');
  }
}

/**
 * Calcula el precio por unidad base (escala 4) y el precio unitario de la
 * línea (escala 2). `totalPriceCents / quantity` en el backend equivale a
 * redondear `totalPriceCents * 1000 / quantityMilli` céntimos.
 */
export function normalizePriceLine(input: PriceLineInput): NormalizedPriceLine {
  const { quantityMilli, unit, totalPriceCents, unitPriceCents } = input;
  if (!Number.isSafeInteger(quantityMilli) || quantityMilli <= 0) {
    throw new RangeError('La cantidad debe ser un entero positivo en milésimas');
  }
  if (!Number.isSafeInteger(totalPriceCents) || totalPriceCents < 0) {
    throw new RangeError('El importe total debe ser un entero no negativo en céntimos');
  }
  if (unitPriceCents !== null && (!Number.isSafeInteger(unitPriceCents) || unitPriceCents < 0)) {
    throw new RangeError('El precio unitario debe ser un entero no negativo en céntimos');
  }

  const { baseUnit, multiplier } = baseUnitAndMultiplier(unit);
  const quantity = BigInt(quantityMilli);
  const total = BigInt(totalPriceCents);
  const normalizedPriceScaled4 = divideHalfUp(total * multiplier, quantity);
  const resolvedUnitPriceCents =
    unitPriceCents !== null ? unitPriceCents : Number(divideHalfUp(total * 1000n, quantity));

  return {
    baseUnit,
    normalizedPriceScaled4,
    unitPriceCents: resolvedUnitPriceCents,
  };
}
