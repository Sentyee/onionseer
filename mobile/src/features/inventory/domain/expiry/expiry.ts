import type { FoodGroup, ShelfLifeRule } from '@/src/features/catalog/domain/catalog';
import type { ExpiryCatalogLookup, ExpirySource, ItemKind, ItemState, Location } from '../types';

/**
 * Motor puro de caducidad (dominio, sin React ni base de datos).
 *
 * Las fechas son días naturales `YYYY-MM-DD`. Los instantes UTC se convierten a
 * día local con la zona horaria del hogar, nunca con UTC ni con la zona del
 * dispositivo. La aritmética de días es calendario puro (UTC interno de fecha,
 * sin horas) para no depender del huso ni de los cambios de hora.
 */

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MILLIS = 86_400_000;
const formatterCache = new Map<string, Intl.DateTimeFormat>();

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

/** Día local `YYYY-MM-DD` de un instante ISO en la zona horaria del hogar. */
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

/** Suma días naturales a una fecha `YYYY-MM-DD` (soporta años bisiestos y cambio de año). */
export function addDaysToIsoDate(date: string, days: number): string {
  if (!isValidIsoCalendarDate(date)) {
    throw new Error(`Fecha inválida: ${date}`);
  }
  const [year, month, day] = date.split('-').map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day) + days * DAY_MILLIS);
  const shiftedYear = String(shifted.getUTCFullYear()).padStart(4, '0');
  const shiftedMonth = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const shiftedDay = String(shifted.getUTCDate()).padStart(2, '0');
  return `${shiftedYear}-${shiftedMonth}-${shiftedDay}`;
}

/** Días naturales de `from` a `to` (positivo si `to` es posterior). */
export function daysBetweenIsoDates(from: string, to: string): number {
  const [fromYear, fromMonth, fromDay] = from.split('-').map(Number);
  const [toYear, toMonth, toDay] = to.split('-').map(Number);
  const fromUtc = Date.UTC(fromYear, fromMonth - 1, fromDay);
  const toUtc = Date.UTC(toYear, toMonth - 1, toDay);
  return Math.round((toUtc - fromUtc) / DAY_MILLIS);
}

export interface ShelfLifeScope {
  foodId: string | null;
  foodGroup: FoodGroup | null;
}

/**
 * Busca la regla exacta para ubicación y estado: primero por alimento y, si no
 * existe, por grupo. Para `THAWED` la ubicación es irrelevante. Nunca inventa
 * una regla por defecto.
 */
export function findShelfLifeRule(
  rules: readonly ShelfLifeRule[],
  scope: ShelfLifeScope,
  location: Location,
  state: ItemState,
): ShelfLifeRule | null {
  const matchesLocation = (rule: ShelfLifeRule): boolean =>
    state === 'THAWED' || rule.location === location;
  if (scope.foodId !== null) {
    const foodRule = rules.find(
      (rule) => rule.foodId === scope.foodId && rule.state === state && matchesLocation(rule),
    );
    if (foodRule) {
      return foodRule;
    }
  }
  if (scope.foodGroup !== null) {
    const groupRule = rules.find(
      (rule) => rule.foodGroup === scope.foodGroup && rule.state === state && matchesLocation(rule),
    );
    if (groupRule) {
      return groupRule;
    }
  }
  return null;
}

export interface ExpiryInput {
  kind: ItemKind;
  state: ItemState;
  location: Location;
  /** `products.catalog_food_id` (null en platos o productos personalizados). */
  catalogFoodId: string | null;
  /** `products.food_group` como respaldo si no hay alimento concreto. */
  foodGroup: FoodGroup | null;
  purchasedOn: string | null;
  printedExpiry: string | null;
  createdAt: string;
  locationSince: string;
  openedAt: string | null;
  thawedAt: string | null;
}

export type ExpiryMissingReason = 'missing_rule' | 'missing_timestamp';

export type ExpiryCalculation =
  | {
      status: 'calculated';
      expiresOn: string;
      expirySource: Exclude<ExpirySource, 'USER'>;
    }
  | { status: 'missing'; reason: ExpiryMissingReason };

const MISSING_RULE: ExpiryCalculation = { status: 'missing', reason: 'missing_rule' };
const MISSING_TIMESTAMP: ExpiryCalculation = {
  status: 'missing',
  reason: 'missing_timestamp',
};

/**
 * Calcula la caducidad que corresponde a la situación actual del lote según
 * `docs/03-data-model.md#expiry-calculation`. Devuelve `missing` si falta una regla o el instante
 * necesario (filas antiguas abiertas/descongeladas sin timestamp): en ese caso
 * la UI pide fecha manual y nunca se inventa un valor.
 */
export function calculateExpiry(
  input: ExpiryInput,
  lookup: ExpiryCatalogLookup,
  timeZone: string,
): ExpiryCalculation {
  let foodId: string | null = null;
  let foodGroup: FoodGroup | null = null;
  if (input.kind === 'PREPARED_DISH') {
    foodGroup = 'PLATO_PREPARADO';
  } else if (input.catalogFoodId !== null) {
    const food = lookup.getFood(input.catalogFoodId);
    if (food) {
      foodId = food.id;
      foodGroup = food.foodGroup;
    } else {
      // El catálogo local puede no tener aún el alimento: usar el grupo de respaldo.
      foodGroup = input.foodGroup;
    }
  } else {
    foodGroup = input.foodGroup;
  }
  const rules = lookup.listRules();
  const ruleFor = (state: ItemState): ShelfLifeRule | null =>
    findShelfLifeRule(rules, { foodId, foodGroup }, input.location, state);

  if (input.state === 'THAWED') {
    if (input.thawedAt === null) {
      return MISSING_TIMESTAMP;
    }
    const rule = ruleFor('THAWED');
    if (!rule) {
      return MISSING_RULE;
    }
    return {
      status: 'calculated',
      expiresOn: addDaysToIsoDate(localDateOfInstant(input.thawedAt, timeZone), rule.days),
      expirySource: 'RULE',
    };
  }

  if (input.location === 'FREEZER') {
    // Congelado (SEALED u OPENED): reinicia la vida útil desde el día que se
    // congeló e ignora la fecha impresa.
    const rule = ruleFor(input.state);
    if (!rule) {
      return MISSING_RULE;
    }
    return {
      status: 'calculated',
      expiresOn: addDaysToIsoDate(localDateOfInstant(input.locationSince, timeZone), rule.days),
      expirySource: 'RULE',
    };
  }

  if (input.state === 'OPENED') {
    if (input.openedAt === null) {
      return MISSING_TIMESTAMP;
    }
    const rule = ruleFor('OPENED');
    if (!rule) {
      return MISSING_RULE;
    }
    const ruleDate = addDaysToIsoDate(localDateOfInstant(input.openedAt, timeZone), rule.days);
    if (input.printedExpiry !== null) {
      // Empate incluido: gana la fecha impresa.
      if (input.printedExpiry <= ruleDate) {
        return {
          status: 'calculated',
          expiresOn: input.printedExpiry,
          expirySource: 'PRINTED',
        };
      }
      return { status: 'calculated', expiresOn: ruleDate, expirySource: 'RULE' };
    }
    return { status: 'calculated', expiresOn: ruleDate, expirySource: 'RULE' };
  }

  // SEALED en Despensa o Nevera.
  if (input.printedExpiry !== null) {
    return {
      status: 'calculated',
      expiresOn: input.printedExpiry,
      expirySource: 'PRINTED',
    };
  }
  const rule = ruleFor('SEALED');
  if (!rule) {
    return MISSING_RULE;
  }
  const baseDate =
    input.kind === 'PREPARED_DISH'
      ? localDateOfInstant(input.locationSince, timeZone)
      : (input.purchasedOn ?? localDateOfInstant(input.createdAt, timeZone));
  return {
    status: 'calculated',
    expiresOn: addDaysToIsoDate(baseDate, rule.days),
    expirySource: 'RULE',
  };
}

export type ExpiryStatus =
  | { kind: 'none' }
  | { kind: 'today' }
  | { kind: 'in_days'; days: number }
  | { kind: 'expired'; daysPast: number };

/** Estado de caducidad respecto al "hoy" local del hogar (para la marca visual). */
export function describeExpiry(
  expiresOn: string | null,
  nowIso: string,
  timeZone: string,
): ExpiryStatus {
  if (expiresOn === null || !isValidIsoCalendarDate(expiresOn)) {
    return { kind: 'none' };
  }
  const today = localDateOfInstant(nowIso, timeZone);
  const difference = daysBetweenIsoDates(today, expiresOn);
  if (difference < 0) {
    return { kind: 'expired', daysPast: -difference };
  }
  if (difference === 0) {
    return { kind: 'today' };
  }
  return { kind: 'in_days', days: difference };
}
