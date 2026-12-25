import { eq } from 'drizzle-orm';

import type { AppDatabase } from '@/src/core/database/client';
import {
  foodCatalog,
  inventoryItems,
  inventoryMovements,
  products,
} from '@/src/core/database/schema';
import {
  itemFromRow,
  movementFromRow,
  productFromRow,
} from '@/src/features/inventory/data/mappers';
import type {
  NutritionFoodRow,
  NutritionLocalRepository,
  NutritionLocalSnapshot,
} from '@/src/features/nutrition/domain/nutritionLocalRepository';

/**
 * Lee el inventario local (lotes, productos, movimientos y grupos del
 * catálogo) para calcular la dieta desde SQLite. Solamente lectura: el
 * cálculo y la UI son offline-first y no crean tablas nuevas.
 */
export function createSqliteNutritionLocalRepository(db: AppDatabase): NutritionLocalRepository {
  return {
    loadSnapshot(householdId: string): NutritionLocalSnapshot {
      const movementRows = db
        .select()
        .from(inventoryMovements)
        .where(eq(inventoryMovements.householdId, householdId))
        .all();
      const itemRows = db
        .select()
        .from(inventoryItems)
        .where(eq(inventoryItems.householdId, householdId))
        .all();
      const productRows = db
        .select()
        .from(products)
        .where(eq(products.householdId, householdId))
        .all();
      const foodRows: NutritionFoodRow[] = db
        .select({ id: foodCatalog.id, foodGroup: foodCatalog.foodGroup })
        .from(foodCatalog)
        .all();

      return {
        movements: movementRows.map(movementFromRow),
        items: itemRows.map(itemFromRow),
        products: productRows.map(productFromRow),
        foods: foodRows,
      };
    },
  };
}
