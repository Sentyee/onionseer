import type { NutritionTargets } from './nutritionTargets';

/** Contrato de caché local de la configuración nutricional (SQLite en la app). */
export interface NutritionTargetsRepository {
  getCached(): NutritionTargets | null;
  save(targets: NutritionTargets): void;
}
