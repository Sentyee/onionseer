import {
  isValidPriceDate,
  priceMonthBounds,
  resolvePriceMonth,
} from '@/src/features/prices/domain/calendar';

/**
 * Calendario puro de estadísticas de desperdicio: mes natural o rango
 * inclusivo en la zona horaria del hogar (nunca la del dispositivo), con
 * máximo de 366 días inclusivos como en el backend.
 */

export const MAX_WASTE_STATS_RANGE_DAYS = 366;

export class InvalidWasteStatsRangeError extends Error {
  readonly code = 'invalid_waste_stats_range';

  constructor() {
    super('El rango de fechas de las estadísticas de desperdicio no es válido');
    this.name = 'InvalidWasteStatsRangeError';
  }
}

export interface WasteStatsRange {
  from: string;
  to: string;
}

const DAY_MS = 86_400_000;
const formatterCache = new Map<string, Intl.DateTimeFormat>();

function normalizeOptionalDate(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  const trimmed = raw.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function parseDate(raw: string): string {
  const trimmed = raw.trim();
  if (!isValidPriceDate(trimmed)) {
    throw new InvalidWasteStatsRangeError();
  }
  return trimmed;
}

function inclusiveDays(from: string, to: string): number {
  const fromMs = Date.parse(`${from}T00:00:00.000Z`);
  const toMs = Date.parse(`${to}T00:00:00.000Z`);
  return Math.round((toMs - fromMs) / DAY_MS) + 1;
}

/** Mes natural `YYYY-MM` (o el actual del hogar) como rango local inclusivo. */
export function resolveWasteStatsMonthRange(
  monthRaw: string | null | undefined,
  now: string,
  timezone: string,
): WasteStatsRange {
  const month = resolvePriceMonth(monthRaw, now, timezone);
  return priceMonthBounds(month);
}

/**
 * Resuelve el rango de estadísticas: sin extremos usa el mes natural actual en
 * la zona horaria del hogar; con extremos exige ambos, fechas ISO válidas,
 * `from <= to` y como máximo 366 días inclusivos.
 */
export function resolveWasteStatsRange(
  fromRaw: string | null | undefined,
  toRaw: string | null | undefined,
  now: string,
  timezone: string,
): WasteStatsRange {
  const fromInput = normalizeOptionalDate(fromRaw);
  const toInput = normalizeOptionalDate(toRaw);
  if (fromInput === null && toInput === null) {
    return resolveWasteStatsMonthRange(null, now, timezone);
  }
  if (fromInput === null || toInput === null) {
    throw new InvalidWasteStatsRangeError();
  }
  const from = parseDate(fromInput);
  const to = parseDate(toInput);
  if (from > to) {
    throw new InvalidWasteStatsRangeError();
  }
  if (inclusiveDays(from, to) > MAX_WASTE_STATS_RANGE_DAYS) {
    throw new InvalidWasteStatsRangeError();
  }
  return { from, to };
}

function getDateFormatter(timezone: string): Intl.DateTimeFormat {
  const key = timezone.trim().length > 0 ? timezone.trim() : 'UTC';
  const cached = formatterCache.get(key);
  if (cached) {
    return cached;
  }
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: key,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  } catch {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  }
  formatterCache.set(key, formatter);
  return formatter;
}

/** Fecha local `YYYY-MM-DD` de un instante ISO en la zona horaria indicada. */
export function localDateInTimeZone(instant: string, timezone: string): string {
  const date = new Date(instant);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Instante inválido: ${instant}`);
  }
  const parts = getDateFormatter(timezone).formatToParts(date);
  let year = '';
  let month = '';
  let day = '';
  for (const part of parts) {
    if (part.type === 'year') {
      year = part.value;
    } else if (part.type === 'month') {
      month = part.value;
    } else if (part.type === 'day') {
      day = part.value;
    }
  }
  return `${year.padStart(4, '0')}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
}

/**
 * Comprueba si un instante cae en el rango local inclusivo. Equivale al rango
 * semiabierto UTC `[inicio de from local, inicio del día siguiente a to local)`
 * que usa el backend; un instante inválido queda fuera.
 */
export function isInstantInWasteStatsRange(
  instant: string,
  from: string,
  to: string,
  timezone: string,
): boolean {
  try {
    const localDate = localDateInTimeZone(instant, timezone);
    return localDate >= from && localDate <= to;
  } catch {
    return false;
  }
}
