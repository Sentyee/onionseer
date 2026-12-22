import type { ShelfLifeRule } from '@/src/features/catalog/domain/catalog';
import type { CatalogRepository } from '@/src/features/catalog/domain/catalogRepository';
import type { CatalogApi } from './catalogApi';

export interface CatalogSyncServiceOptions {
  api: CatalogApi;
  repository: CatalogRepository;
  isOnline?: () => Promise<boolean>;
}

export interface CatalogSyncResult {
  status: 'synced' | 'offline';
  foods: number;
  rules: number;
}

/** Mayor `updatedAt` entre el último conocido y las reglas recibidas. */
export function latestRuleTimestamp(
  current: string | null,
  rules: readonly ShelfLifeRule[],
): string | null {
  let latest = current;
  let latestMs = current !== null ? Date.parse(current) : Number.NaN;
  for (const rule of rules) {
    const ms = Date.parse(rule.updatedAt);
    if (Number.isNaN(ms)) {
      continue;
    }
    if (latest === null || Number.isNaN(latestMs) || ms > latestMs) {
      latest = rule.updatedAt;
      latestMs = ms;
    }
  }
  return latest;
}

/**
 * Sincroniza el catálogo global y las reglas por deltas (el catálogo de
 * alimentos es pequeño y se refresca entero; las reglas usan `since`).
 *
 * - Comparte una única petición en vuelo si hay varios disparadores a la vez.
 * - Sin red no llama a la API y conserva la caché.
 * - Solo escribe en SQLite cuando ambas respuestas son válidas.
 */
export class CatalogSyncService {
  private readonly api: CatalogApi;
  private readonly repository: CatalogRepository;
  private readonly isOnline: () => Promise<boolean>;
  private inFlight: Promise<CatalogSyncResult> | null = null;

  constructor(options: CatalogSyncServiceOptions) {
    this.api = options.api;
    this.repository = options.repository;
    this.isOnline = options.isOnline ?? (async () => true);
  }

  sync(): Promise<CatalogSyncResult> {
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

  private async run(): Promise<CatalogSyncResult> {
    if (!(await this.isOnline())) {
      return { status: 'offline', foods: 0, rules: 0 };
    }

    const since = this.repository.getLastSyncedAt();
    const [foods, rules] = await Promise.all([
      this.api.listFoods(),
      this.api.listShelfLifeRules(since),
    ]);
    const nextLastSyncedAt = latestRuleTimestamp(since, rules);
    this.repository.applySync(foods, rules, nextLastSyncedAt);
    return { status: 'synced', foods: foods.length, rules: rules.length };
  }
}
