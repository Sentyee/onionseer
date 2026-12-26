import type { Unit } from '@/src/features/inventory/domain/types';
import { formatMilliToQuantity } from '@/src/features/inventory/domain/quantity';
import { formatPriceCents } from '@/src/features/prices/domain/format';
import type { WasteStatsGroup } from './types';

/** Formato y claves i18next del dominio puro de estadísticas de desperdicio. */

function isEnglish(language: string): boolean {
  return language.toLowerCase().startsWith('en');
}

function decimalSeparator(language: string): string {
  return isEnglish(language) ? '.' : ',';
}

/** Cantidad en milésimas localizada sin ceros finales (1500 -> "1,5" / "1.5"). */
export function formatStatsQuantity(milli: number, language: string): string {
  const raw = formatMilliToQuantity(milli);
  return isEnglish(language) ? raw : raw.replace('.', ',');
}

/** Cantidad con su unidad localizada (p. ej. "1,5 kg", "200 g", "2 ud"). */
export function formatStatsQuantityWithUnit(
  milli: number,
  unit: Unit,
  language: string,
  unitLabel: string,
): string {
  return `${formatStatsQuantity(milli, language)} ${unitLabel}`;
}

/**
 * Tasa de desperdicio escalada a 4 decimales (717n = 0,0717) como porcentaje
 * localizado con hasta 2 decimales: "7,17 %" en es, "7.17%" en en. `null` se
 * muestra como raya.
 */
export function formatWasteRatePercent(rateScaled4: bigint | null, language: string): string {
  if (rateScaled4 === null) {
    return '—';
  }
  const negative = rateScaled4 < 0n;
  const absolute = rateScaled4 < 0n ? -rateScaled4 : rateScaled4;
  const whole = absolute / 100n;
  let fraction = (absolute % 100n).toString().padStart(2, '0');
  while (fraction.length > 0 && fraction.endsWith('0')) {
    fraction = fraction.slice(0, -1);
  }
  const amount =
    fraction.length > 0 ? `${whole}${decimalSeparator(language)}${fraction}` : `${whole}`;
  const signed = `${negative ? '-' : ''}${amount}`;
  return isEnglish(language) ? `${signed}%` : `${signed} %`;
}

/** Importe estimado en céntimos con el mismo formato que el resto de precios. */
export function formatStatsValueCents(cents: number, language: string): string {
  return formatPriceCents(cents, language);
}

export function statsGroupLabelKey(group: WasteStatsGroup): string {
  return `stats.groups.${group}`;
}
