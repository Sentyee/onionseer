import type { FoodGroup } from '@/src/features/catalog/domain/catalog';
import {
  resolveNutritionFoodGroup,
  type NutritionBalanceFood,
  type NutritionBalanceGroup,
  type NutritionBalanceProduct,
} from './nutritionBalance';
import type { ItemKind } from '@/src/features/inventory/domain/types';

/**
 * Avisos de equilibrio calculados solo con SQLite local: stock activo de la
 * despensa (lotes no borrados con cantidad > 0 en cualquier ubicación) y el
 * resultado semanal de raciones. En la semana en curso los grupos están
 * `IN_PROGRESS` de lunes a jueves, así que no se emite aviso de consumo bajo
 * hasta que el motor los evalúa desde el viernes.
 */

export type NutritionPantryWarningCode =
  'NO_FRESH_PRODUCE' | 'NO_STOCK_GROUP' | 'LOW_WEEKLY_GROUPS';

export interface NutritionPantryWarning {
  code: NutritionPantryWarningCode;
  groups: FoodGroup[];
}

export interface NutritionPantryStockItem {
  id: string;
  householdId: string;
  productId: string | null;
  kind: ItemKind;
  quantityMilli: number;
  deletedAt: string | null;
}

export interface NutritionPantryWarningsInput {
  householdId: string;
  groups: readonly NutritionBalanceGroup[];
  activeItems: readonly NutritionPantryStockItem[];
  products: readonly NutritionBalanceProduct[];
  foods: readonly NutritionBalanceFood[];
}

export function computePantryWarnings(
  input: NutritionPantryWarningsInput,
): NutritionPantryWarning[] {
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

  const warnings: NutritionPantryWarning[] = [];
  const hasFruit = stockedGroups.has('FRUTA');
  const hasVegetable = stockedGroups.has('VERDURA');
  if (!hasFruit && !hasVegetable) {
    warnings.push({ code: 'NO_FRESH_PRODUCE', groups: ['FRUTA', 'VERDURA'] });
  } else if (!hasFruit) {
    warnings.push({ code: 'NO_STOCK_GROUP', groups: ['FRUTA'] });
  } else if (!hasVegetable) {
    warnings.push({ code: 'NO_STOCK_GROUP', groups: ['VERDURA'] });
  }

  const lowGroups = input.groups
    .filter((group) => group.targetRations > 0 && group.status === 'LOW')
    .map((group) => group.group);
  if (lowGroups.length > 0) {
    warnings.push({ code: 'LOW_WEEKLY_GROUPS', groups: lowGroups });
  }

  return warnings;
}
