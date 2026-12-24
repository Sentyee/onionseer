import { eq } from 'drizzle-orm';

import type { AppDatabase } from '@/src/core/database/client';
import { appSettings } from '@/src/core/database/schema';
import {
  parseNutritionTargetsResponse,
  type NutritionTargets,
} from '@/src/features/nutrition/domain/nutritionTargets';
import type { NutritionTargetsRepository } from '@/src/features/nutrition/domain/nutritionTargetsRepository';

const NUTRITION_TARGETS_KEY = 'nutrition_targets';

/**
 * Caché local de la configuración nutricional global en `app_settings`. Se
 * valida al leer; si el contenido está corrupto se comporta como si no hubiera
 * caché (nunca se usan valores inventados).
 */
export function createSqliteNutritionTargetsRepository(
  db: AppDatabase,
): NutritionTargetsRepository {
  return {
    getCached(): NutritionTargets | null {
      const row = db
        .select({ value: appSettings.value })
        .from(appSettings)
        .where(eq(appSettings.key, NUTRITION_TARGETS_KEY))
        .get();
      if (!row) {
        return null;
      }
      try {
        return parseNutritionTargetsResponse(JSON.parse(row.value) as unknown);
      } catch {
        return null;
      }
    },

    save(targets) {
      const value = JSON.stringify(targets);
      db.insert(appSettings)
        .values({ key: NUTRITION_TARGETS_KEY, value })
        .onConflictDoUpdate({
          target: appSettings.key,
          set: { value },
        })
        .run();
    },
  };
}
