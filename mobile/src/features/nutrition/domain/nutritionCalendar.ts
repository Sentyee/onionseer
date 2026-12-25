/**
 * Calendario puro para la dieta equilibrada: semana natural lunes-domingo en la
 * zona horaria del hogar. La aritmética de días usa días civiles enteros, sin
 * sumar milisegundos, para no depender de la zona del dispositivo ni de los
 * cambios de hora.
 */

export const NUTRITION_MAX_LOOKBACK_WEEKS = 4;
/** Viernes (1 = lunes): primer día en que se evalúa el objetivo de la semana en curso. */
export const NUTRITION_EVALUATION_DAY = 5;

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const formatterCache = new Map<string, Intl.DateTimeFormat>();

export interface NutritionWeek {
  weekStart: string;
  weekEnd: string;
  inProgress: boolean;
  elapsedDays: number;
}

export class InvalidNutritionPeriodError extends Error {
  readonly code = 'invalid_nutrition_period';

  constructor() {
    super('Periodo nutricional inválido');
    this.name = 'InvalidNutritionPeriodError';
  }
}

function getDateFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    formatterCache.set(timeZone, formatter);
  }
  return formatter;
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    return isLeapYear(year) ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

export function isValidIsoCalendarDate(value: string): boolean {
  const match = ISO_DATE_PATTERN.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
}

interface CivilDate {
  year: number;
  month: number;
  day: number;
}

function parseIsoDate(value: string): CivilDate {
  if (!isValidIsoCalendarDate(value)) {
    throw new Error(`Fecha inválida: ${value}`);
  }
  const [year, month, day] = value.split('-').map(Number);
  return { year, month, day };
}

function formatIsoDate({ year, month, day }: CivilDate): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Días civiles desde 1970-01-01 (algoritmo de calendario proléptico gregoriano). */
function civilToEpochDay({ year, month, day }: CivilDate): number {
  const adjustedYear = month <= 2 ? year - 1 : year;
  const era = Math.floor((adjustedYear >= 0 ? adjustedYear : adjustedYear - 399) / 400);
  const yearOfEra = adjustedYear - era * 400;
  const dayOfYear = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  const dayOfEra =
    yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
  return era * 146097 + dayOfEra - 719468;
}

function epochDayToCivil(epochDay: number): CivilDate {
  const shifted = epochDay + 719468;
  const era = Math.floor((shifted >= 0 ? shifted : shifted - 146096) / 146097);
  const dayOfEra = shifted - era * 146097;
  const yearOfEra = Math.floor(
    (dayOfEra -
      Math.floor(dayOfEra / 1460) +
      Math.floor(dayOfEra / 36524) -
      Math.floor(dayOfEra / 146096)) /
      365,
  );
  const year = yearOfEra + era * 400;
  const dayOfYear =
    dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
  const monthPrime = Math.floor((5 * dayOfYear + 2) / 153);
  const day = dayOfYear - Math.floor((153 * monthPrime + 2) / 5) + 1;
  const month = monthPrime + (monthPrime < 10 ? 3 : -9);
  return { year: year + (month <= 2 ? 1 : 0), month, day };
}

/** Suma días naturales a una fecha YYYY-MM-DD (soporta bisiestos y cambios de año/mes). */
export function addCalendarDays(date: string, days: number): string {
  const epochDay = civilToEpochDay(parseIsoDate(date)) + days;
  return formatIsoDate(epochDayToCivil(epochDay));
}

/** Días naturales de `from` a `to` (positivo si `to` es posterior). */
export function calendarDaysBetween(from: string, to: string): number {
  return civilToEpochDay(parseIsoDate(to)) - civilToEpochDay(parseIsoDate(from));
}

/** Día de la semana con lunes = 0 y domingo = 6. */
export function weekdayMondayFirst(date: string): number {
  const epochDay = civilToEpochDay(parseIsoDate(date));
  return (((epochDay + 3) % 7) + 7) % 7;
}

/** Día local YYYY-MM-DD de un instante ISO en la zona horaria del hogar. */
export function localDateOfInstant(instant: string, timeZone: string): string {
  const date = new Date(instant);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Instante inválido: ${instant}`);
  }
  const parts = getDateFormatter(timeZone).formatToParts(date);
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

/** Lunes de la semana natural que contiene la fecha local. */
export function mondayWeekStart(date: string): string {
  return addCalendarDays(date, -weekdayMondayFirst(date));
}

/**
 * Resuelve la semana natural del periodo. `requestedWeekStart` puede omitirse
 * para la semana en curso; si no es lunes, está en el futuro o supera 4
 * semanas atrás, lanza InvalidNutritionPeriodError.
 */
export function resolveNutritionWeek(
  today: string,
  requestedWeekStart?: string | null,
): NutritionWeek {
  const currentWeekStart = mondayWeekStart(today);
  if (requestedWeekStart !== undefined && requestedWeekStart !== null) {
    if (
      !isValidIsoCalendarDate(requestedWeekStart) ||
      weekdayMondayFirst(requestedWeekStart) !== 0 ||
      requestedWeekStart > currentWeekStart ||
      calendarDaysBetween(requestedWeekStart, currentWeekStart) > NUTRITION_MAX_LOOKBACK_WEEKS * 7
    ) {
      throw new InvalidNutritionPeriodError();
    }
  }
  const weekStart = requestedWeekStart ?? currentWeekStart;
  const inProgress = weekStart === currentWeekStart;
  const elapsedDays = inProgress ? weekdayMondayFirst(today) + 1 : 7;
  return {
    weekStart,
    weekEnd: addCalendarDays(weekStart, 6),
    inProgress,
    elapsedDays,
  };
}
