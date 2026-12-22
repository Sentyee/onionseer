import type { ApiClient } from '@/src/core/network/apiClient';
import {
  parseFoodCatalogResponse,
  parseShelfLifeRulesResponse,
  type FoodCatalogEntry,
  type ShelfLifeRule,
} from '@/src/features/catalog/domain/catalog';

export interface CatalogApi {
  listFoods(): Promise<FoodCatalogEntry[]>;
  listShelfLifeRules(since: string | null): Promise<ShelfLifeRule[]>;
}

export function createCatalogApi(client: ApiClient): CatalogApi {
  return {
    async listFoods() {
      const body = await client.request<unknown>('/catalog/foods');
      return parseFoodCatalogResponse(body);
    },

    async listShelfLifeRules(since) {
      const query = since !== null && since.length > 0 ? `?since=${encodeURIComponent(since)}` : '';
      const body = await client.request<unknown>(`/catalog/shelf-life-rules${query}`, {
        statusCodes: { 400: 'validation' },
      });
      return parseShelfLifeRulesResponse(body);
    },
  };
}
