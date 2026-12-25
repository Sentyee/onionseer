import { normalizeSearchText } from '@/src/features/catalog/domain/catalog';
import type { FoodGroup } from '@/src/features/catalog/domain/catalog';
import type { ItemKind, MovementType, Unit } from '@/src/features/inventory/domain/types';
import {
  resolveNutritionFoodGroup,
  type NutritionBalanceFood,
  type NutritionBalanceProduct,
} from './nutritionBalance';
import { calendarDaysBetween, localDateOfInstant, resolveNutritionWeek } from './nutritionCalendar';

/**
 * Detalle local de alimentos consumidos en una semana natural. Usa solo
 * movimientos `CONSUME` y los nombres ya guardados en SQLite (producto o
 * notas/receta del plato preparado); no consulta la red ni crea tablas.
 *
 * Además de los consumos de la semana, busca el consumo anterior de cada
 * alimento en todo el historial local para indicar cuándo se comió por última
 * vez antes de esa semana (útil p. ej. para alimentos que no conviene repetir
 * más de una vez al mes).
 */

export interface NutritionHistoryMovement {
  id: string;
  householdId: string;
  itemId: string;
  type: MovementType;
  quantityDeltaMilli: number | null;
  createdAt: string;
}

export interface NutritionHistoryItem {
  id: string;
  householdId: string;
  productId: string | null;
  kind: ItemKind;
  unit: Unit;
  recipeRef: string | null;
}

export interface NutritionHistoryProduct extends NutritionBalanceProduct {
  name: string;
}

export interface NutritionHistoryInput {
  householdId: string;
  timeZone: string;
  /** Fecha local del hogar (YYYY-MM-DD) que define la semana en curso. */
  today: string;
  weekStart?: string | null;
  movements: readonly NutritionHistoryMovement[];
  items: readonly NutritionHistoryItem[];
  products: readonly NutritionHistoryProduct[];
  foods: readonly NutritionBalanceFood[];
}

export interface ConsumedFoodEvent {
  id: string;
  /** Día local del hogar en formato YYYY-MM-DD. */
  date: string;
  createdAt: string;
  quantityMilli: number;
  unit: Unit;
}

export interface ConsumedFoodEntry {
  /** Identidad estable dentro del hogar (producto, plato por nombre o lote). */
  key: string;
  name: string | null;
  kind: ItemKind;
  group: FoodGroup | null;
  events: ConsumedFoodEvent[];
  consumedOnDays: string[];
  firstConsumedOn: string;
  lastConsumedOn: string;
  /** Último consumo del mismo alimento antes del lunes de la semana. */
  previousConsumedOn: string | null;
  /** Días naturales entre ese consumo anterior y el primer consumo de la semana. */
  daysSincePrevious: number | null;
}

export interface NutritionConsumptionDetail {
  weekStart: string;
  weekEnd: string;
  entries: ConsumedFoodEntry[];
}

interface MutableEntry {
  key: string;
  name: string | null;
  kind: ItemKind;
  group: FoodGroup | null;
  events: ConsumedFoodEvent[];
  latestBefore: { createdAt: string; id: string; date: string } | null;
}

function isNewerInstant(
  candidate: { createdAt: string; id: string },
  current: { createdAt: string; id: string } | null,
): boolean {
  if (!current) {
    return true;
  }
  const candidateTime = Date.parse(candidate.createdAt);
  const currentTime = Date.parse(current.createdAt);
  const safeCandidate = Number.isNaN(candidateTime) ? 0 : candidateTime;
  const safeCurrent = Number.isNaN(currentTime) ? 0 : currentTime;
  if (safeCandidate !== safeCurrent) {
    return safeCandidate > safeCurrent;
  }
  return candidate.id > current.id;
}

function compareNames(left: ConsumedFoodEntry, right: ConsumedFoodEntry): number {
  const leftName = left.name !== null ? normalizeSearchText(left.name) : '';
  const rightName = right.name !== null ? normalizeSearchText(right.name) : '';
  if (leftName !== rightName) {
    return leftName < rightName ? -1 : 1;
  }
  return left.key < right.key ? -1 : left.key > right.key ? 1 : 0;
}

function resolveFoodIdentity(
  householdId: string,
  item: NutritionHistoryItem,
  productsById: ReadonlyMap<string, NutritionHistoryProduct>,
  foodsById: ReadonlyMap<string, NutritionBalanceFood>,
): { key: string; name: string | null; group: FoodGroup | null } {
  const product = item.productId !== null ? productsById.get(item.productId) : undefined;
  const ownProduct =
    item.kind === 'INGREDIENT' && product && product.householdId === householdId ? product : null;
  const group = resolveNutritionFoodGroup(householdId, item, productsById, foodsById);

  if (item.kind === 'PREPARED_DISH') {
    const recipeName = item.recipeRef?.trim() ?? '';
    if (recipeName.length > 0) {
      const normalized = normalizeSearchText(recipeName);
      return {
        key: `dish:${normalized}`,
        name: recipeName,
        group,
      };
    }
    return { key: `item:${item.id}`, name: null, group };
  }

  if (item.productId !== null && ownProduct) {
    return {
      key: `product:${item.productId}`,
      name: ownProduct.name,
      group,
    };
  }
  return {
    key: `item:${item.id}`,
    name: ownProduct?.name ?? null,
    group,
  };
}

export function computeConsumptionDetail(input: NutritionHistoryInput): NutritionConsumptionDetail {
  const week = resolveNutritionWeek(input.today, input.weekStart);

  const itemsById = new Map<string, NutritionHistoryItem>();
  for (const item of input.items) {
    if (item.householdId === input.householdId) {
      itemsById.set(item.id, item);
    }
  }
  const productsById = new Map<string, NutritionHistoryProduct>();
  for (const product of input.products) {
    if (product.householdId === input.householdId) {
      productsById.set(product.id, product);
    }
  }
  const foodsById = new Map<string, NutritionBalanceFood>();
  for (const food of input.foods) {
    foodsById.set(food.id, food);
  }

  const entriesByKey = new Map<string, MutableEntry>();
  for (const movement of input.movements) {
    if (
      movement.householdId !== input.householdId ||
      movement.type !== 'CONSUME' ||
      movement.quantityDeltaMilli === null ||
      movement.quantityDeltaMilli === 0
    ) {
      continue;
    }
    const item = itemsById.get(movement.itemId);
    if (!item || item.householdId !== input.householdId) {
      continue;
    }
    const date = localDateOfInstant(movement.createdAt, input.timeZone);
    if (date > week.weekEnd) {
      continue;
    }
    const identity = resolveFoodIdentity(input.householdId, item, productsById, foodsById);
    let entry = entriesByKey.get(identity.key);
    if (!entry) {
      entry = {
        key: identity.key,
        name: identity.name,
        kind: item.kind,
        group: identity.group,
        events: [],
        latestBefore: null,
      };
      entriesByKey.set(identity.key, entry);
    } else {
      if (identity.name !== null) {
        entry.name = identity.name;
      }
      if (identity.group !== null) {
        entry.group = identity.group;
      }
    }

    if (date < week.weekStart) {
      const candidate = {
        createdAt: movement.createdAt,
        id: movement.id,
        date,
      };
      if (isNewerInstant(candidate, entry.latestBefore)) {
        entry.latestBefore = candidate;
      }
      continue;
    }

    entry.events.push({
      id: movement.id,
      date,
      createdAt: movement.createdAt,
      quantityMilli: Math.abs(movement.quantityDeltaMilli),
      unit: item.unit,
    });
  }

  const entries: ConsumedFoodEntry[] = [];
  for (const entry of entriesByKey.values()) {
    if (entry.events.length === 0) {
      continue;
    }
    entry.events.sort((left, right) => {
      const leftTime = Date.parse(left.createdAt);
      const rightTime = Date.parse(right.createdAt);
      const safeLeft = Number.isNaN(leftTime) ? 0 : leftTime;
      const safeRight = Number.isNaN(rightTime) ? 0 : rightTime;
      if (safeLeft !== safeRight) {
        return safeLeft - safeRight;
      }
      return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
    });
    const consumedOnDays = [...new Set(entry.events.map((event) => event.date))].sort();
    const firstConsumedOn = entry.events[0].date;
    const lastConsumedOn = entry.events[entry.events.length - 1].date;
    const previousConsumedOn = entry.latestBefore?.date ?? null;
    entries.push({
      key: entry.key,
      name: entry.name,
      kind: entry.kind,
      group: entry.group,
      events: entry.events,
      consumedOnDays,
      firstConsumedOn,
      lastConsumedOn,
      previousConsumedOn,
      daysSincePrevious:
        previousConsumedOn !== null
          ? calendarDaysBetween(previousConsumedOn, firstConsumedOn)
          : null,
    });
  }
  entries.sort(compareNames);

  return {
    weekStart: week.weekStart,
    weekEnd: week.weekEnd,
    entries,
  };
}

/** Filtra el detalle de la semana por nombre de alimento/producto normalizado. */
export function filterConsumedFoodEntries(
  entries: readonly ConsumedFoodEntry[],
  query: string,
): ConsumedFoodEntry[] {
  const needle = normalizeSearchText(query);
  if (needle.length === 0) {
    return [...entries];
  }
  return entries.filter(
    (entry) => entry.name !== null && normalizeSearchText(entry.name).includes(needle),
  );
}
