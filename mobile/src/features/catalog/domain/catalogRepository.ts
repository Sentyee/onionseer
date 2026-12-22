import type { FoodCatalogEntry, ShelfLifeRule } from './catalog';

/**
 * Contrato entre la sincronización del catálogo y la caché local (SQLite).
 * `applySync` debe ser atómico e idempotente (upsert por UUID).
 */
export interface CatalogRepository {
  getLastSyncedAt(): string | null;
  applySync(
    foods: readonly FoodCatalogEntry[],
    rules: readonly ShelfLifeRule[],
    lastSyncedAt: string | null,
  ): void;
  listFoods(): FoodCatalogEntry[];
  getFood(foodId: string): FoodCatalogEntry | null;
  searchFoods(query: string): FoodCatalogEntry[];
  listRules(): ShelfLifeRule[];
}
