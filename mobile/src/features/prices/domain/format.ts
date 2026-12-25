import type { PriceBaseUnit, PriceComparisonRank, PriceFoodGroup } from './types';

/** Formato y claves i18next es/en del dominio puro de precios. */

function isEnglish(language: string): boolean {
  return language.toLowerCase().startsWith('en');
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
