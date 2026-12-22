import { asc, eq } from 'drizzle-orm';

import type { AppDatabase } from '@/src/core/database/client';
import { catalogSyncState, foodCatalog, shelfLifeRules } from '@/src/core/database/schema';
import {
  searchFoodCatalog,
  type FoodCatalogEntry,
  type ShelfLifeRule,
} from '@/src/features/catalog/domain/catalog';
import type { CatalogRepository } from '@/src/features/catalog/domain/catalogRepository';

const SYNC_STATE_ID = 'global';

type FoodRow = typeof foodCatalog.$inferSelect;
type RuleRow = typeof shelfLifeRules.$inferSelect;

function foodFromRow(row: FoodRow): FoodCatalogEntry {
  return {
    id: row.id,
    nameEs: row.nameEs,
    nameEn: row.nameEn,
    foodGroup: row.foodGroup,
    defaultUnit: row.defaultUnit,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function foodToRow(food: FoodCatalogEntry) {
  return {
    id: food.id,
    nameEs: food.nameEs,
    nameEn: food.nameEn,
    foodGroup: food.foodGroup,
    defaultUnit: food.defaultUnit,
    createdAt: food.createdAt,
    updatedAt: food.updatedAt,
  };
}

function ruleFromRow(row: RuleRow): ShelfLifeRule {
  return {
    id: row.id,
    foodId: row.foodId,
    foodGroup: row.foodGroup,
    location: row.location,
    state: row.state,
    days: row.days,
    notesEs: row.notesEs,
    notesEn: row.notesEn,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function ruleToRow(rule: ShelfLifeRule) {
  return {
    id: rule.id,
    foodId: rule.foodId,
    foodGroup: rule.foodGroup,
    location: rule.location,
    state: rule.state,
    days: rule.days,
    notesEs: rule.notesEs,
    notesEn: rule.notesEn,
    createdAt: rule.createdAt,
    updatedAt: rule.updatedAt,
  };
}

/**
 * Caché local de solo lectura del catálogo global y sus reglas. La
 * sincronización hace upsert idempotente por UUID en una única transacción
 * junto con los metadatos de última sincronización.
 */
export function createSqliteCatalogRepository(db: AppDatabase): CatalogRepository {
  return {
    getLastSyncedAt() {
      const row = db
        .select({ lastSyncedAt: catalogSyncState.lastSyncedAt })
        .from(catalogSyncState)
        .where(eq(catalogSyncState.id, SYNC_STATE_ID))
        .get();
      return row?.lastSyncedAt ?? null;
    },

    applySync(foods, rules, lastSyncedAt) {
      db.transaction((tx) => {
        for (const food of foods) {
          const row = foodToRow(food);
          tx.insert(foodCatalog)
            .values(row)
            .onConflictDoUpdate({
              target: foodCatalog.id,
              set: {
                nameEs: row.nameEs,
                nameEn: row.nameEn,
                foodGroup: row.foodGroup,
                defaultUnit: row.defaultUnit,
                createdAt: row.createdAt,
                updatedAt: row.updatedAt,
              },
            })
            .run();
        }

        for (const rule of rules) {
          const row = ruleToRow(rule);
          tx.insert(shelfLifeRules)
            .values(row)
            .onConflictDoUpdate({
              target: shelfLifeRules.id,
              set: {
                foodId: row.foodId,
                foodGroup: row.foodGroup,
                location: row.location,
                state: row.state,
                days: row.days,
                notesEs: row.notesEs,
                notesEn: row.notesEn,
                createdAt: row.createdAt,
                updatedAt: row.updatedAt,
              },
            })
            .run();
        }

        tx.insert(catalogSyncState)
          .values({ id: SYNC_STATE_ID, lastSyncedAt })
          .onConflictDoUpdate({
            target: catalogSyncState.id,
            set: { lastSyncedAt },
          })
          .run();
      });
    },

    listFoods() {
      return db.select().from(foodCatalog).orderBy(asc(foodCatalog.nameEs)).all().map(foodFromRow);
    },

    getFood(foodId: string): FoodCatalogEntry | null {
      const row: FoodRow | undefined = db
        .select()
        .from(foodCatalog)
        .where(eq(foodCatalog.id, foodId))
        .get();
      return row ? foodFromRow(row) : null;
    },

    searchFoods(query) {
      return searchFoodCatalog(this.listFoods(), query);
    },

    listRules() {
      return db
        .select()
        .from(shelfLifeRules)
        .orderBy(asc(shelfLifeRules.updatedAt), asc(shelfLifeRules.id))
        .all()
        .map(ruleFromRow);
    },
  };
}
