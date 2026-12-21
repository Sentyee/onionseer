/**
 * Conversión entre cantidades decimales escritas por el usuario y enteros en
 * milésimas. Se usan enteros porque `0.1 + 0.2` en coma flotante no es exacto
 * y el backend guarda NUMERIC(12,3).
 *
 * Límites espejo del backend: `@DecimalMin(0, exclusive)` y `@Digits(9, 3)`.
 * El máximo es 999.999.999,999 -> 999_999_999_999 milésimas, que cabe de sobra
 * en un entero seguro de JavaScript.
 */

export const MAX_QUANTITY_MILLI = 999_999_999_999;
const QUANTITY_PATTERN = /^\d+(?:[.,]\d+)?$/;

/** Convierte texto decimal a milésimas; devuelve null si no es una cantidad válida (> 0). */
export function parseQuantityToMilli(raw: string): number | null {
  const trimmed = raw.trim();
  if (!QUANTITY_PATTERN.test(trimmed)) {
    return null;
  }
  const normalized = trimmed.replace(',', '.');
  const [integerPart, fractionPart = ''] = normalized.split('.');
  if (fractionPart.length > 3) {
    return null;
  }
  // Los ceros a la izquierda no cuentan como dígitos significativos.
  const significantInteger = integerPart.replace(/^0+(?=\d)/, '');
  if (significantInteger.length > 9) {
    return null;
  }
  const milli = Number(significantInteger) * 1000 + Number(fractionPart.padEnd(3, '0'));
  if (!Number.isSafeInteger(milli) || milli <= 0 || milli > MAX_QUANTITY_MILLI) {
    return null;
  }
  return milli;
}

/** Formatea milésimas como decimal compacto sin ceros finales (1500 -> "1.5"). */
export function formatMilliToQuantity(milli: number): string {
  const sign = milli < 0 ? '-' : '';
  const absolute = Math.abs(Math.trunc(milli));
  const whole = Math.floor(absolute / 1000);
  const fraction = absolute % 1000;
  if (fraction === 0) {
    return `${sign}${whole}`;
  }
  const fractionText = String(fraction).padStart(3, '0').replace(/0+$/, '');
  return `${sign}${whole}.${fractionText}`;
}

export function isValidQuantityMilli(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value > 0 &&
    value <= MAX_QUANTITY_MILLI
  );
}
