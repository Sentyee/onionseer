import type { ApiClient } from '@/src/core/network/apiClient';
import { parsePullResponse, parsePushResponse } from './wire';
import type { SyncApi } from './syncTypes';

export function createSyncApi(client: ApiClient): SyncApi {
  return {
    async pull(householdId, since) {
      const query = since !== null && since.length > 0 ? `?since=${encodeURIComponent(since)}` : '';
      const body = await client.request<unknown>(
        `/households/${encodeURIComponent(householdId)}/sync/pull${query}`,
        { statusCodes: { 400: 'invalid_cursor' } },
      );
      return parsePullResponse(body);
    },

    async push(householdId, changes) {
      const body = await client.request<unknown>(
        `/households/${encodeURIComponent(householdId)}/sync/push`,
        { method: 'POST', body: { changes } },
      );
      return parsePushResponse(body);
    },
  };
}
