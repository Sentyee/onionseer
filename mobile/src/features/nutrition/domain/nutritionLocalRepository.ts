import type { FoodCatalogEntry, FoodGroup } from '@/src/features/catalog/domain/catalog';
import type {
  InventoryItem,
  InventoryMovement,
  Product,
} from '@/src/features/inventory/domain/types';
import type { ShoppingItem } from '@/src/features/shopping/domain/types';

/**
 * Contrato de lectura local para el análisis de dieta (SQLite en la app).
 * Incluye filas borradas lógicamente porque los movimientos históricos deben
 * conservar el nombre/grupo del producto o lote; nunca consulta la red.
 */

export interface NutritionFoodRow {
  id: string;
  foodGroup: FoodGroup;
}

export interface NutritionLocalSnapshot {
  movements: InventoryMovement[];
  items: InventoryItem[];
  products: Product[];
  foods: NutritionFoodRow[];
  /** Catálogo completo cacheado para proponer alimentos candidatos sin red. */
  catalogFoods: FoodCatalogEntry[];
  /** Lista de la compra local para detectar pendientes y no duplicar sugerencias. */
  shoppingItems: ShoppingItem[];
}

export interface NutritionLocalRepository {
  loadSnapshot(householdId: string): NutritionLocalSnapshot;
}
