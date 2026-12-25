import { FOOD_GROUPS, isFoodGroup, type FoodGroup } from '@/src/features/catalog/domain/catalog';
import type { ItemKind, MovementType, Unit } from '@/src/features/inventory/domain/types';
import {
  NUTRITION_EVALUATION_DAY,
  localDateOfInstant,
  resolveNutritionWeek,
} from './nutritionCalendar';
import type { NutritionGroupTarget, NutritionServing, NutritionTargets } from './nutritionTargets';

/**
 * Motor puro del equilibrio semanal por grupos de alimentos (espejo del
 * backend). Solo cuentan movimientos CONSUME del hogar dentro de la semana
 * natural lunes-domingo en la zona horaria del hogar; los DISCARD no cuentan.
 *
 * El grupo se resuelve por product.catalogFoodId → food_catalog.foodGroup y,
 * si no, por product.foodGroup. Los platos preparados son siempre
 * PLATO_PREPARADO: con `portions` se reparten proporcionalmente a la cantidad
 * original del lote antes de su primer consumo/descarte; sin ellas se usan las
 * equivalencias de ración. Sin grupo resoluble la cantidad se expresa como
 * SIN_CLASIFICAR con las equivalencias de OTROS solo como conversor genérico.
 * Las raciones son estimaciones redondeadas a 3 decimales (HALF_UP).
 */

export type NutritionBalanceStatus = 'IN_PROGRESS' | 'LOW' | 'BALANCED' | 'HIGH';

export interface NutritionBalanceMovement {
  id: string;
  householdId: string;
  itemId: string;
  type: MovementType;
  quantityDeltaMilli: number | null;
  createdAt: string;
}

export interface NutritionBalanceItem {
  id: string;
  householdId: string;
  productId: string | null;
  kind: ItemKind;
  unit: Unit;
  portions: number | null;
}

export interface NutritionBalanceProduct {
  id: string;
  householdId: string;
  catalogFoodId: string | null;
  foodGroup: FoodGroup | null;
}

export interface NutritionBalanceFood {
  id: string;
  foodGroup: FoodGroup;
}

export interface NutritionBalanceInput {
  householdId: string;
  /** Instante ISO que define el "hoy" local del hogar. */
  now: string;
  timeZone: string;
  weekStart?: string | null;
  targets: NutritionTargets;
  movements: readonly NutritionBalanceMovement[];
  items: readonly NutritionBalanceItem[];
  products: readonly NutritionBalanceProduct[];
  foods: readonly NutritionBalanceFood[];
}

export interface NutritionBalanceGroup {
  group: FoodGroup;
  rations: number;
  targetRations: number;
  status: NutritionBalanceStatus;
}

export interface NutritionBalance {
  weekStart: string;
  weekEnd: string;
  inProgress: boolean;
  elapsedDays: number;
  groups: NutritionBalanceGroup[];
  unclassifiedRations: number;
}

export interface NutritionBalanceTotals {
  classifiedRations: number;
  unclassifiedRations: number;
  totalRations: number;
  targetRations: number;
}

export type NutritionBalanceWarningCode =
  'UNCLASSIFIED_CONSUMPTIONS' | 'UNCONVERTIBLE_CONSUMPTIONS';

export interface NutritionBalanceWarning {
  code: NutritionBalanceWarningCode;
  count: number;
}

export interface NutritionBalanceResult extends NutritionBalance {
  totals: NutritionBalanceTotals;
  warnings: NutritionBalanceWarning[];
}

function normalizeRations(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }
  const rounded = Math.floor(value * 1000 + 0.5 + 1e-9) / 1000;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function divideIfPresent(numerator: number, divisor: number | null): number | null {
  if (divisor === null || !Number.isFinite(divisor) || divisor <= 0) {
    return null;
  }
  return numerator / divisor;
}

function convertByServing(
  consumedMilli: number,
  unit: Unit,
  serving: NutritionServing,
): number | null {
  const consumed = consumedMilli / 1000;
  switch (unit) {
    case 'G':
      return divideIfPresent(consumed, serving.grams);
    case 'KG':
      return divideIfPresent(consumed * 1000, serving.grams);
    case 'ML':
      return divideIfPresent(consumed, serving.milliliters);
    case 'L':
      return divideIfPresent(consumed * 1000, serving.milliliters);
    case 'UNIT':
      return divideIfPresent(consumed, serving.units);
    default:
      return null;
  }
}

function compareMovements(left: NutritionBalanceMovement, right: NutritionBalanceMovement): number {
  const leftTime = Date.parse(left.createdAt);
  const rightTime = Date.parse(right.createdAt);
  const safeLeft = Number.isNaN(leftTime) ? 0 : leftTime;
  const safeRight = Number.isNaN(rightTime) ? 0 : rightTime;
  if (safeLeft !== safeRight) {
    return safeLeft - safeRight;
  }
  if (left.id < right.id) {
    return -1;
  }
  if (left.id > right.id) {
    return 1;
  }
  return 0;
}

/**
 * Cantidad del lote antes de su primer consumo o descarte. Se calcula con el
 * prefijo de los movimientos de cantidad, sin depender de la cantidad actual.
 */
function batchQuantitiesByItem(
  householdId: string,
  movements: readonly NutritionBalanceMovement[],
): Map<string, number> {
  const byItem = new Map<string, NutritionBalanceMovement[]>();
  for (const movement of movements) {
    if (movement.householdId !== householdId) {
      continue;
    }
    const list = byItem.get(movement.itemId);
    if (list) {
      list.push(movement);
    } else {
      byItem.set(movement.itemId, [movement]);
    }
  }
  const result = new Map<string, number>();
  for (const [itemId, list] of byItem) {
    list.sort(compareMovements);
    let running = 0;
    for (const movement of list) {
      if (movement.type === 'CONSUME' || movement.type === 'DISCARD') {
        result.set(itemId, running);
        break;
      }
      if (typeof movement.quantityDeltaMilli === 'number') {
        running += movement.quantityDeltaMilli;
      }
    }
  }
  return result;
}

export interface NutritionGroupItem {
  kind: ItemKind;
  productId: string | null;
}

export function resolveNutritionFoodGroup(
  householdId: string,
  item: NutritionGroupItem,
  productsById: ReadonlyMap<string, NutritionBalanceProduct>,
  foodsById: ReadonlyMap<string, NutritionBalanceFood>,
): FoodGroup | null {
  if (item.kind === 'PREPARED_DISH') {
    return 'PLATO_PREPARADO';
  }
  if (item.kind !== 'INGREDIENT' || item.productId === null) {
    return null;
  }
  const product = productsById.get(item.productId);
  if (!product || product.householdId !== householdId) {
    return null;
  }
  if (product.catalogFoodId !== null) {
    const food = foodsById.get(product.catalogFoodId);
    if (food && isFoodGroup(food.foodGroup)) {
      return food.foodGroup;
    }
  }
  return product.foodGroup !== null && isFoodGroup(product.foodGroup) ? product.foodGroup : null;
}

function statusFor(
  inProgress: boolean,
  elapsedDays: number,
  rations: number,
  target: number,
): NutritionBalanceStatus {
  if (inProgress && elapsedDays < NUTRITION_EVALUATION_DAY) {
    return 'IN_PROGRESS';
  }
  if (rations < target) {
    return 'LOW';
  }
  if (rations > target) {
    return 'HIGH';
  }
  return 'BALANCED';
}

function buildTargetLookup(targets: NutritionTargets): Map<FoodGroup, NutritionGroupTarget> {
  const byGroup = new Map<FoodGroup, NutritionGroupTarget>();
  for (const target of targets.groups) {
    byGroup.set(target.group, target);
  }
  if (FOOD_GROUPS.some((group) => !byGroup.has(group))) {
    throw new Error('La configuración nutricional no define todos los grupos');
  }
  return byGroup;
}

/** Devuelve solo la parte del resultado que replica el contrato de la API. */
export function toNutritionBalanceResponse(result: NutritionBalanceResult): NutritionBalance {
  return {
    weekStart: result.weekStart,
    weekEnd: result.weekEnd,
    inProgress: result.inProgress,
    elapsedDays: result.elapsedDays,
    groups: result.groups,
    unclassifiedRations: result.unclassifiedRations,
  };
}

export function computeNutritionBalance(input: NutritionBalanceInput): NutritionBalanceResult {
  const targetsByGroup = buildTargetLookup(input.targets);
  const otros = targetsByGroup.get('OTROS');
  if (!otros) {
    throw new Error('La configuración nutricional no define todos los grupos');
  }

  const today = localDateOfInstant(input.now, input.timeZone);
  const week = resolveNutritionWeek(today, input.weekStart);

  const itemsById = new Map<string, NutritionBalanceItem>();
  for (const item of input.items) {
    if (item.householdId === input.householdId) {
      itemsById.set(item.id, item);
    }
  }
  const productsById = new Map<string, NutritionBalanceProduct>();
  for (const product of input.products) {
    if (product.householdId === input.householdId) {
      productsById.set(product.id, product);
    }
  }
  const foodsById = new Map<string, NutritionBalanceFood>();
  for (const food of input.foods) {
    foodsById.set(food.id, food);
  }

  const exactByGroup = new Map<FoodGroup, number>();
  for (const target of input.targets.groups) {
    exactByGroup.set(target.group, 0);
  }
  let exactUnclassified = 0;
  let unclassifiedCount = 0;
  let unconvertibleCount = 0;

  const batchQuantities = batchQuantitiesByItem(input.householdId, input.movements);

  for (const movement of input.movements) {
    if (
      movement.householdId !== input.householdId ||
      movement.type !== 'CONSUME' ||
      movement.quantityDeltaMilli === null ||
      movement.quantityDeltaMilli === 0
    ) {
      continue;
    }
    const localDay = localDateOfInstant(movement.createdAt, input.timeZone);
    if (localDay < week.weekStart || localDay > week.weekEnd) {
      continue;
    }

    const consumedMilli = Math.abs(movement.quantityDeltaMilli);
    const item = itemsById.get(movement.itemId);
    if (!item || item.householdId !== input.householdId) {
      unconvertibleCount++;
      continue;
    }

    const group = resolveNutritionFoodGroup(input.householdId, item, productsById, foodsById);
    let rations: number | null = null;
    if (group !== null) {
      const target = targetsByGroup.get(group);
      if (target) {
        if (
          group === 'PLATO_PREPARADO' &&
          item.kind === 'PREPARED_DISH' &&
          item.portions !== null &&
          item.portions > 0
        ) {
          const batchMilli = batchQuantities.get(item.id);
          if (batchMilli !== undefined && batchMilli > 0) {
            rations = (consumedMilli * item.portions) / batchMilli;
          }
        }
        if (rations === null) {
          rations = convertByServing(consumedMilli, item.unit, target.serving);
        }
        if (rations !== null) {
          exactByGroup.set(group, (exactByGroup.get(group) ?? 0) + rations);
          continue;
        }
      }
    }

    // Sin grupo resoluble o sin equivalencia para su unidad: SIN_CLASIFICAR con
    // el conversor genérico de OTROS, sin asignarle ese grupo.
    const generic = convertByServing(consumedMilli, item.unit, otros.serving);
    if (generic !== null) {
      exactUnclassified += generic;
      unclassifiedCount++;
    } else {
      unconvertibleCount++;
    }
  }

  const groups: NutritionBalanceGroup[] = [];
  let classifiedTotal = 0;
  let targetTotal = 0;
  for (const target of input.targets.groups) {
    const rations = normalizeRations(exactByGroup.get(target.group) ?? 0);
    groups.push({
      group: target.group,
      rations,
      targetRations: target.weeklyTargetRations,
      status: statusFor(week.inProgress, week.elapsedDays, rations, target.weeklyTargetRations),
    });
    classifiedTotal += rations;
    targetTotal += target.weeklyTargetRations;
  }

  const unclassifiedRations = normalizeRations(exactUnclassified);
  const classifiedRations = normalizeRations(classifiedTotal);
  const totals: NutritionBalanceTotals = {
    classifiedRations,
    unclassifiedRations,
    totalRations: normalizeRations(classifiedRations + unclassifiedRations),
    targetRations: normalizeRations(targetTotal),
  };

  const warnings: NutritionBalanceWarning[] = [];
  if (unclassifiedCount > 0) {
    warnings.push({ code: 'UNCLASSIFIED_CONSUMPTIONS', count: unclassifiedCount });
  }
  if (unconvertibleCount > 0) {
    warnings.push({ code: 'UNCONVERTIBLE_CONSUMPTIONS', count: unconvertibleCount });
  }

  return {
    weekStart: week.weekStart,
    weekEnd: week.weekEnd,
    inProgress: week.inProgress,
    elapsedDays: week.elapsedDays,
    groups,
    unclassifiedRations,
    totals,
    warnings,
  };
}
