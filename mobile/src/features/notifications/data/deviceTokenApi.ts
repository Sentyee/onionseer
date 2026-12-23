import type { ApiClient } from '@/src/core/network/apiClient';

/** Registro/baja del token FCM del móvil para el usuario autenticado. */
export interface DeviceTokenApi {
  register(fcmToken: string): Promise<void>;
  unregister(fcmToken: string): Promise<void>;
}

export function createDeviceTokenApi(client: ApiClient): DeviceTokenApi {
  return {
    async register(fcmToken) {
      await client.request<unknown>('/users/me/devices', {
        method: 'POST',
        body: { fcmToken },
        statusCodes: { 400: 'validation' },
      });
    },

    async unregister(fcmToken) {
      await client.request<unknown>('/users/me/devices', {
        method: 'DELETE',
        body: { fcmToken },
        statusCodes: { 400: 'validation' },
      });
    },
  };
}
