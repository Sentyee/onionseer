import type { FoodGroup } from '@/src/features/catalog/domain/catalog';
import type {
  InventoryItem,
  InventoryMovement,
  Product,
} from '@/src/features/inventory/domain/types';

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
}

export interface NutritionLocalRepository {
  loadSnapshot(householdId: string): NutritionLocalSnapshot;
}
