import type { ApiClient } from '@/src/core/network/apiClient';
import {
  parseHousehold,
  parsePagedHouseholds,
  type Household,
} from '@/src/features/household/domain/household';

export interface HouseholdApi {
  listAll(): Promise<Household[]>;
  create(name: string): Promise<Household>;
  join(code: string): Promise<Household>;
}

const PAGE_SIZE = 100;

export function createHouseholdApi(client: ApiClient): HouseholdApi {
  return {
    /** GET /households es paginado; recorre todas las páginas (máximo 100 por página). */
    async listAll() {
      const result: Household[] = [];
      let page = 0;
      let totalPages = 1;
      do {
        const body = await client.request<unknown>(`/households?page=${page}&size=${PAGE_SIZE}`);
        const parsed = parsePagedHouseholds(body);
        result.push(...parsed.content);
        totalPages = parsed.totalPages;
        page += 1;
      } while (page < totalPages);
      return result;
    },

    async create(name) {
      const body = await client.request<unknown>('/households', {
        method: 'POST',
        body: { name },
        statusCodes: { 400: 'validation' },
      });
      return parseHousehold(body);
    },

    async join(code) {
      const body = await client.request<unknown>('/households/join', {
        method: 'POST',
        body: { code },
        statusCodes: { 400: 'invalid_invitation', 409: 'already_member' },
      });
      return parseHousehold(body);
    },
  };
}
