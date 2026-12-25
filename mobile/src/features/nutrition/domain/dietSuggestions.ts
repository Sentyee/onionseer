import type { FoodCatalogEntry, FoodGroup } from '@/src/features/catalog/domain/catalog';
import { isFoodGroup } from '@/src/features/catalog/domain/catalog';
import {
  MAX_QUANTITY_MILLI,
  formatMilliToQuantity,
} from '@/src/features/inventory/domain/quantity';
import type { InventoryItem, Unit } from '@/src/features/inventory/domain/types';
import { isUnit } from '@/src/features/inventory/domain/types';
import {
  resolveNutritionFoodGroup,
  type NutritionBalance,
  type NutritionBalanceFood,
  type NutritionBalanceProduct,
} from './nutritionBalance';
import type { NutritionServing, NutritionTargets } from './nutritionTargets';

/**
 * Motor puro de sugerencias de compra equilibradas (espejo del backend).
 *
 * Para cada grupo con objetivo positivo que esté por debajo del objetivo semanal
 * (LOW) o sin stock activo en la despensa, propone un único alimento del catálogo
 * local ordenado por nombre en español y UUID. La cantidad sale de las
 * equivalencias de ración configuradas y del déficit semanal (o de una ración si
 * solo falta stock). No inventa densidades ni datos externos: si el candidato no
 * tiene equivalencia para su unidad por defecto, prueba el siguiente y, si
 * ninguno aplica, omite el grupo.
 */

export type DietSuggestionReason = 'LOW' | 'NO_STOCK';

export interface DietSuggestion {
  group: FoodGroup;
  reason: DietSuggestionReason;
  foodCatalogId: string;
  nameEs: string;
  nameEn: string;
  quantityMilli: number;
  unit: Unit;
}

export interface DietSuggestionsResult {
  weekStart: string;
  weekEnd: string;
  inProgress: boolean;
  elapsedDays: number;
  suggestions: DietSuggestion[];
}

export interface DietSuggestionsInput {
  householdId: string;
  targets: NutritionTargets;
  /** Equilibrio de la semana en curso (el que se quiere equilibrar). */
  balance: NutritionBalance;
  activeItems: readonly InventoryItem[];
  products: readonly NutritionBalanceProduct[];
  foods: readonly NutritionBalanceFood[];
  catalogFoods: readonly FoodCatalogEntry[];
}

function normalizeQuantityMilli(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }
  const rounded = Math.floor(value * 1000 + 0.5 + 1e-9);
  return Math.min(Math.max(rounded, 0), MAX_QUANTITY_MILLI);
}

function servingAmount(unit: Unit, serving: NutritionServing): number | null {
  let amount: number | null;
  switch (unit) {
    case 'UNIT':
      amount = serving.units;
      break;
    case 'G':
      amount = serving.grams;
      break;
    case 'KG':
      amount = serving.grams === null ? null : serving.grams / 1000;
      break;
    case 'ML':
      amount = serving.milliliters;
      break;
    case 'L':
      amount = serving.milliliters === null ? null : serving.milliliters / 1000;
      break;
    default:
      return null;
  }
  if (amount === null || !Number.isFinite(amount) || amount <= 0) {
    return null;
  }
  return amount;
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

export function computeDietSuggestions(input: DietSuggestionsInput): DietSuggestionsResult {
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

  const stockedGroups = new Set<FoodGroup>();
  for (const item of input.activeItems) {
    if (
      item.householdId !== input.householdId ||
      item.deletedAt !== null ||
      item.quantityMilli <= 0
    ) {
      continue;
    }
    const group = resolveNutritionFoodGroup(input.householdId, item, productsById, foodsById);
    if (group !== null) {
      stockedGroups.add(group);
    }
  }

  const foodsByGroup = new Map<FoodGroup, FoodCatalogEntry[]>();
  const sortedFoods = [...input.catalogFoods].sort((left, right) => {
    const byName = compareText(left.nameEs, right.nameEs);
    return byName !== 0 ? byName : compareText(left.id, right.id);
  });
  for (const food of sortedFoods) {
    const list = foodsByGroup.get(food.foodGroup);
    if (list) {
      list.push(food);
    } else {
      foodsByGroup.set(food.foodGroup, [food]);
    }
  }

  const balanceByGroup = new Map(input.balance.groups.map((group) => [group.group, group]));
  const suggestions: DietSuggestion[] = [];
  for (const target of input.targets.groups) {
    if (!Number.isFinite(target.weeklyTargetRations) || target.weeklyTargetRations <= 0) {
      continue;
    }
    const groupBalance = balanceByGroup.get(target.group);
    if (!groupBalance) {
      continue;
    }
    const low = groupBalance.status === 'LOW';
    const noStock = !stockedGroups.has(target.group);
    if (!low && !noStock) {
      continue;
    }
    const rationsToCover = low ? target.weeklyTargetRations - groupBalance.rations : 1;
    if (!Number.isFinite(rationsToCover) || rationsToCover <= 0) {
      continue;
    }
    for (const food of foodsByGroup.get(target.group) ?? []) {
      const perRation = servingAmount(food.defaultUnit, target.serving);
      if (perRation === null) {
        continue;
      }
      const quantityMilli = normalizeQuantityMilli(rationsToCover * perRation);
      if (quantityMilli <= 0) {
        continue;
      }
      suggestions.push({
        group: target.group,
        reason: low ? 'LOW' : 'NO_STOCK',
        foodCatalogId: food.id,
        nameEs: food.nameEs,
        nameEn: food.nameEn,
        quantityMilli,
        unit: food.defaultUnit,
      });
      break;
    }
  }

  return {
    weekStart: input.balance.weekStart,
    weekEnd: input.balance.weekEnd,
    inProgress: input.balance.inProgress,
    elapsedDays: input.balance.elapsedDays,
    suggestions,
  };
}

/** Parte del resultado que replica el contrato JSON del endpoint. */
export function toDietSuggestionsResponse(result: DietSuggestionsResult) {
  return {
    weekStart: result.weekStart,
    weekEnd: result.weekEnd,
    inProgress: result.inProgress,
    elapsedDays: result.elapsedDays,
    suggestions: result.suggestions.map((suggestion) => ({
      group: suggestion.group,
      reason: suggestion.reason,
      foodCatalogId: suggestion.foodCatalogId,
      nameEs: suggestion.nameEs,
      nameEn: suggestion.nameEn,
      quantity: Number(formatMilliToQuantity(suggestion.quantityMilli)),
      unit: suggestion.unit,
    })),
  };
}

function parsePositiveQuantityToMilli(value: unknown): number | null {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) {
      return null;
    }
    const milli = Math.floor(value * 1000 + 0.5 + 1e-9);
    if (milli <= 0 || milli > MAX_QUANTITY_MILLI) {
      return null;
    }
    return milli;
  }
  if (typeof value !== 'string') {
    return null;
  }
  const match = /^(\d+)(?:\.(\d{1,3}))?$/.exec(value.trim());
  if (!match) {
    return null;
  }
  const significantInteger = match[1].replace(/^0+(?=\d)/, '');
  if (significantInteger.length > 9) {
    return null;
  }
  const milli = Number(significantInteger) * 1000 + Number((match[2] ?? '').padEnd(3, '0'));
  if (!Number.isSafeInteger(milli) || milli <= 0 || milli > MAX_QUANTITY_MILLI) {
    return null;
  }
  return milli;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Valida la respuesta de `GET /households/{hid}/shopping/diet-suggestions`. */
export function parseDietSuggestionsResponse(value: unknown): DietSuggestionsResult {
  if (!isRecord(value)) {
    throw new Error('Respuesta de sugerencias de dieta inválida');
  }
  const { weekStart, weekEnd, inProgress, elapsedDays, suggestions } = value;
  if (
    typeof weekStart !== 'string' ||
    typeof weekEnd !== 'string' ||
    typeof inProgress !== 'boolean' ||
    typeof elapsedDays !== 'number' ||
    !Number.isInteger(elapsedDays) ||
    elapsedDays < 1 ||
    elapsedDays > 7 ||
    !Array.isArray(suggestions)
  ) {
    throw new Error('Respuesta de sugerencias de dieta inválida');
  }
  const parsed: DietSuggestion[] = suggestions.map((raw) => {
    if (!isRecord(raw)) {
      throw new Error('Sugerencia de dieta inválida');
    }
    const { group, reason, foodCatalogId, nameEs, nameEn, quantity, unit } = raw;
    const quantityMilli = parsePositiveQuantityToMilli(quantity);
    if (
      !isFoodGroup(group) ||
      (reason !== 'LOW' && reason !== 'NO_STOCK') ||
      typeof foodCatalogId !== 'string' ||
      foodCatalogId.trim().length === 0 ||
      typeof nameEs !== 'string' ||
      nameEs.trim().length === 0 ||
      typeof nameEn !== 'string' ||
      nameEn.trim().length === 0 ||
      quantityMilli === null ||
      !isUnit(unit)
    ) {
      throw new Error('Sugerencia de dieta inválida');
    }
    return {
      group,
      reason,
      foodCatalogId,
      nameEs,
      nameEn,
      quantityMilli,
      unit,
    };
  });
  return { weekStart, weekEnd, inProgress, elapsedDays, suggestions: parsed };
}
