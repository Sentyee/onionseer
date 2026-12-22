import {
  searchFoodCatalog,
  type FoodCatalogEntry,
  type ShelfLifeRule,
} from '@/src/features/catalog/domain/catalog';
import type { CatalogRepository } from '@/src/features/catalog/domain/catalogRepository';

/** Repositorio en memoria para tests de sincronización y búsqueda offline. */
export class MemoryCatalogRepository implements CatalogRepository {
  readonly foods = new Map<string, FoodCatalogEntry>();
  readonly rules = new Map<string, ShelfLifeRule>();
  lastSyncedAt: string | null = null;

  getLastSyncedAt(): string | null {
    return this.lastSyncedAt;
  }

  applySync(
    foods: readonly FoodCatalogEntry[],
    rules: readonly ShelfLifeRule[],
    lastSyncedAt: string | null,
  ): void {
    for (const food of foods) {
      this.foods.set(food.id, food);
    }
    for (const rule of rules) {
      this.rules.set(rule.id, rule);
    }
    this.lastSyncedAt = lastSyncedAt;
  }

  listFoods(): FoodCatalogEntry[] {
    return [...this.foods.values()].sort((left, right) => left.nameEs.localeCompare(right.nameEs));
  }

  getFood(foodId: string): FoodCatalogEntry | null {
    return this.foods.get(foodId) ?? null;
  }

  searchFoods(query: string): FoodCatalogEntry[] {
    return searchFoodCatalog(this.listFoods(), query);
  }

  listRules(): ShelfLifeRule[] {
    return [...this.rules.values()].sort(
      (left, right) =>
        left.updatedAt.localeCompare(right.updatedAt) || left.id.localeCompare(right.id),
    );
  }
}
