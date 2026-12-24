import type { ApiClient } from '@/src/core/network/apiClient';
import {
  parseNutritionTargetsResponse,
  type NutritionTargets,
} from '@/src/features/nutrition/domain/nutritionTargets';

export interface NutritionApi {
  getTargets(): Promise<NutritionTargets>;
}

export function createNutritionApi(client: ApiClient): NutritionApi {
  return {
    async getTargets() {
      const body = await client.request<unknown>('/nutrition/targets');
      return parseNutritionTargetsResponse(body);
    },
  };
}
