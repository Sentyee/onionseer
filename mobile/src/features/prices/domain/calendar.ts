/**
 * Calendario puro de precios: validación de fechas ISO, rangos inclusivos y
 * mes natural por defecto en la zona horaria del hogar (sin depender de la
 * zona del dispositivo).
 */

export class InvalidPriceRangeError extends Error {
  readonly code = 'invalid_price_range';

  constructor() {
    super('El rango de fechas de precios no es válido');
    this.name = 'InvalidPriceRangeError';
  }
}

export class InvalidPriceMonthError extends Error {
  readonly code = 'invalid_price_month';

  constructor() {
    super('El mes del gasto debe tener formato YYYY-MM');
    this.name = 'InvalidPriceMonthError';
  }
}

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_PATTERN = /^(\d{4})-(\d{2})$/;
const formatterCache = new Map<string, Intl.DateTimeFormat>();

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    return isLeapYear(year) ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

export function isValidPriceDate(value: string): boolean {
  const match = ISO_DATE_PATTERN.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
}

export interface PriceDateRange {
  from: string | null;
  to: string | null;
}

/** Valida `from`/`to` opcionales e inclusivos; vacíos equivalen a sin filtro. */
export function resolvePriceRange(fromRaw?: string | null, toRaw?: string | null): PriceDateRange {
  const from = parseOptionalDate(fromRaw);
  const to = parseOptionalDate(toRaw);
  if (from !== null && to !== null && from > to) {
    throw new InvalidPriceRangeError();
  }
  return { from, to };
}

function parseOptionalDate(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (!isValidPriceDate(trimmed)) {
    throw new InvalidPriceRangeError();
  }
  return trimmed;
}

function getFormatter(timezone: string): Intl.DateTimeFormat {
  const key = timezone.trim().length > 0 ? timezone : 'UTC';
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
    });
  } catch {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      year: 'numeric',
      month: '2-digit',
    });
  }
  formatterCache.set(key, formatter);
  return formatter;
}

/** Mes local YYYY-MM de un instante ISO en la zona horaria del hogar. */
export function localMonthOfInstant(instant: string, timezone: string): string {
  const date = new Date(instant);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Instante inválido: ${instant}`);
  }
  const parts = getFormatter(timezone).formatToParts(date);
  let year = '';
  let month = '';
  for (const part of parts) {
    if (part.type === 'year') {
      year = part.value;
    } else if (part.type === 'month') {
      month = part.value;
    }
  }
  return `${year.padStart(4, '0')}-${month.padStart(2, '0')}`;
}

/** Resuelve el mes `YYYY-MM` o, si se omite, el mes actual del hogar. */
export function resolvePriceMonth(
  monthRaw: string | null | undefined,
  now: string,
  timezone: string,
): string {
  if (monthRaw === null || monthRaw === undefined || monthRaw.trim().length === 0) {
    return localMonthOfInstant(now, timezone);
  }
  const trimmed = monthRaw.trim();
  const match = MONTH_PATTERN.exec(trimmed);
  if (!match) {
    throw new InvalidPriceMonthError();
  }
  const month = Number(match[2]);
  if (month < 1 || month > 12) {
    throw new InvalidPriceMonthError();
  }
  return trimmed;
}

export function priceMonthBounds(month: string): { from: string; to: string } {
  const match = MONTH_PATTERN.exec(month);
  if (!match) {
    throw new InvalidPriceMonthError();
  }
  const year = Number(match[1]);
  const monthNumber = Number(match[2]);
  if (monthNumber < 1 || monthNumber > 12) {
    throw new InvalidPriceMonthError();
  }
  const lastDay = String(daysInMonth(year, monthNumber)).padStart(2, '0');
  return {
    from: `${match[1]}-${match[2]}-01`,
    to: `${match[1]}-${match[2]}-${lastDay}`,
  };
}

/** Desplaza un mes `YYYY-MM` un número entero de meses (hacia atrás si es negativo). */
export function shiftPriceMonth(month: string, deltaMonths: number): string {
  const bounds = priceMonthBounds(month);
  if (!Number.isInteger(deltaMonths)) {
    throw new InvalidPriceMonthError();
  }
  const year = Number(bounds.from.slice(0, 4));
  const monthNumber = Number(bounds.from.slice(5, 7));
  const total = year * 12 + (monthNumber - 1) + deltaMonths;
  const nextYear = Math.floor(total / 12);
  const nextMonth = total - nextYear * 12 + 1;
  if (nextYear < 0 || nextYear > 9999) {
    throw new InvalidPriceMonthError();
  }
  return `${String(nextYear).padStart(4, '0')}-${String(nextMonth).padStart(2, '0')}`;
}
