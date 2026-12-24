import type { NutritionTargets } from '@/src/features/nutrition/domain/nutritionTargets';
import type { NutritionTargetsRepository } from '@/src/features/nutrition/domain/nutritionTargetsRepository';
import type { NutritionApi } from './nutritionApi';

export interface NutritionTargetsServiceOptions {
  api: NutritionApi;
  repository: NutritionTargetsRepository;
  isOnline?: () => Promise<boolean>;
}

export interface NutritionTargetsSyncResult {
  status: 'synced' | 'offline';
  targets: NutritionTargets | null;
}

/**
 * Refresca la configuración nutricional global y la cachea en SQLite.
 *
 * - Comparte una única petición en vuelo entre disparadores concurrentes.
 * - Sin red no llama a la API y devuelve la caché (o null si no hay).
 * - Si la API falla no pisa la última configuración válida.
 */
export class NutritionTargetsService {
  private readonly api: NutritionApi;
  private readonly repository: NutritionTargetsRepository;
  private readonly isOnline: () => Promise<boolean>;
  private inFlight: Promise<NutritionTargetsSyncResult> | null = null;

  constructor(options: NutritionTargetsServiceOptions) {
    this.api = options.api;
    this.repository = options.repository;
    this.isOnline = options.isOnline ?? (async () => true);
  }

  sync(): Promise<NutritionTargetsSyncResult> {
    if (this.inFlight) {
      return this.inFlight;
    }
    const promise = this.run().finally(() => {
      if (this.inFlight === promise) {
        this.inFlight = null;
      }
    });
    this.inFlight = promise;
    return promise;
  }

  getCached(): NutritionTargets | null {
    return this.repository.getCached();
  }

  private async run(): Promise<NutritionTargetsSyncResult> {
    const cached = this.repository.getCached();
    if (!(await this.isOnline())) {
      return { status: 'offline', targets: cached };
    }

    const targets = await this.api.getTargets();
    this.repository.save(targets);
    return { status: 'synced', targets };
  }
}
