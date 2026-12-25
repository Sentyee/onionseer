import { asc, eq } from 'drizzle-orm';

import type { AppDatabase } from '@/src/core/database/client';
import {
  foodCatalog,
  inventoryItems,
  inventoryMovements,
  products,
  shoppingItems,
} from '@/src/core/database/schema';
import type { FoodCatalogEntry } from '@/src/features/catalog/domain/catalog';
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
import { shoppingItemFromRow } from '@/src/features/shopping/data/mappers';

/**
 * Lee el inventario local (lotes, productos, movimientos), el catálogo cacheado
 * y la lista de la compra desde SQLite para calcular la dieta y sus sugerencias
 * sin red. Solamente lectura: no crea tablas nuevas.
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
      const foodRows = db.select().from(foodCatalog).orderBy(asc(foodCatalog.nameEs)).all();
      const catalogFoods: FoodCatalogEntry[] = foodRows.map((row) => ({
        id: row.id,
        nameEs: row.nameEs,
        nameEn: row.nameEn,
        foodGroup: row.foodGroup,
        defaultUnit: row.defaultUnit,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      }));
      const foods: NutritionFoodRow[] = foodRows.map((row) => ({
        id: row.id,
        foodGroup: row.foodGroup,
      }));
      const shoppingRows = db
        .select()
        .from(shoppingItems)
        .where(eq(shoppingItems.householdId, householdId))
        .orderBy(asc(shoppingItems.createdAt), asc(shoppingItems.id))
        .all();

      return {
        movements: movementRows.map(movementFromRow),
        items: itemRows.map(itemFromRow),
        products: productRows.map(productFromRow),
        foods,
        catalogFoods,
        shoppingItems: shoppingRows.map(shoppingItemFromRow),
      };
    },
  };
}
