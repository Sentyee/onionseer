import type { PriceBaseUnit, PriceComparisonRank, PriceFoodGroup } from './types';

/** Formato y claves i18next es/en del dominio puro de precios. */

function isEnglish(language: string): boolean {
  return language.toLowerCase().startsWith('en');
}

function localeFor(language: string): string {
  return isEnglish(language) ? 'en-US' : 'es-ES';
}

function decimalSeparator(language: string): string {
  return isEnglish(language) ? '.' : ',';
}

/** Importe en céntimos formateado con dos decimales y símbolo €. */
export function formatPriceCents(cents: number, language: string): string {
  const negative = cents < 0;
  const absolute = Math.abs(Math.trunc(cents));
  const whole = Math.floor(absolute / 100);
  const fraction = String(absolute % 100).padStart(2, '0');
  const amount = `${whole}${decimalSeparator(language)}${fraction}`;
  if (isEnglish(language)) {
    return `${negative ? '-' : ''}€${amount}`;
  }
  return `${negative ? '-' : ''}${amount} €`;
}

function formatScaled4Amount(value: bigint, language: string): string {
  const negative = value < 0n;
  const absolute = value < 0n ? -value : value;
  const whole = absolute / 10_000n;
  let fraction = (absolute % 10_000n).toString().padStart(4, '0');
  while (fraction.length > 2 && fraction.endsWith('0')) {
    fraction = fraction.slice(0, -1);
  }
  return `${negative ? '-' : ''}${whole}${decimalSeparator(language)}${fraction}`;
}

/** Unidad legible del precio normalizado. */
export function priceBaseUnitLabel(baseUnit: PriceBaseUnit, language: string): string {
  if (baseUnit === 'KG') {
    return 'kg';
  }
  if (baseUnit === 'L') {
    return 'L';
  }
  return isEnglish(language) ? 'unit' : 'ud';
}

/**
 * Precio normalizado (escala 4) con unidad base: `5,00 €/kg`, `1,20 €/L`,
 * `0,67 €/ud` en español; `€5.00/kg`, `€1.20/L`, `€0.67/unit` en inglés.
 */
export function formatNormalizedPrice(
  normalizedPriceScaled4: bigint,
  baseUnit: PriceBaseUnit,
  language: string,
): string {
  const amount = formatScaled4Amount(normalizedPriceScaled4, language);
  const unit = priceBaseUnitLabel(baseUnit, language);
  return isEnglish(language) ? `€${amount}/${unit}` : `${amount} €/${unit}`;
}

export function priceGroupLabelKey(group: PriceFoodGroup): string {
  return `prices.groups.${group}`;
}

function civilDate(date: string): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

/** Fecha civil localizada YYYY-MM-DD (p. ej. "2 dic 2025" en es, "Dec 2, 2025" en en). */
export function formatPriceDay(date: string, language: string): string {
  const formatter = new Intl.DateTimeFormat(localeFor(language), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return formatter.format(civilDate(date));
}

/** Mes YYYY-MM localizado y con inicial mayúscula ("Diciembre de 2026", "December 2026"). */
export function formatPriceMonth(month: string, language: string): string {
  const year = Number(month.slice(0, 4));
  const monthNumber = Number(month.slice(5, 7));
  const formatter = new Intl.DateTimeFormat(localeFor(language), {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const text = formatter.format(new Date(Date.UTC(year, monthNumber - 1, 1)));
  return text.length > 0 ? `${text[0].toUpperCase()}${text.slice(1)}` : text;
}

/** Estado textual de una tienda dentro de un grupo de unidad base. */
export function priceComparisonRank(cheapest: boolean, storeCount: number): PriceComparisonRank {
  if (storeCount <= 1) {
    return 'SINGLE_STORE';
  }
  return cheapest ? 'CHEAPEST' : 'MORE_EXPENSIVE';
}

export function priceComparisonRankLabelKey(rank: PriceComparisonRank): string {
  return `prices.comparisonRank.${rank}`;
}
