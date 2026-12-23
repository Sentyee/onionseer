import type { ApiClient } from '@/src/core/network/apiClient';
import {
  parseNotificationPreferences,
  type NotificationPreferences,
} from '@/src/features/notifications/domain/notificationPreferences';

export interface NotificationPreferencesApi {
  get(householdId: string): Promise<NotificationPreferences>;
  save(householdId: string, preferences: NotificationPreferences): Promise<NotificationPreferences>;
}

function preferencesPath(householdId: string): string {
  return `/households/${encodeURIComponent(householdId)}/notification-preferences`;
}

export function createNotificationPreferencesApi(client: ApiClient): NotificationPreferencesApi {
  return {
    async get(householdId) {
      const body = await client.request<unknown>(preferencesPath(householdId));
      return parseNotificationPreferences(body);
    },

    async save(householdId, preferences) {
      const body = await client.request<unknown>(preferencesPath(householdId), {
        method: 'PUT',
        body: preferences,
        statusCodes: { 400: 'validation' },
      });
      return parseNotificationPreferences(body);
    },
  };
}
