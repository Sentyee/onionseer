import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

export const REMINDERS_CHANNEL_ID = 'reminders';

export type PushPermissionStatus = 'granted' | 'denied' | 'undetermined';

export interface PushPermissionState {
  status: PushPermissionStatus;
  canAskAgain: boolean;
}

export interface PushDeviceClient {
  ensureChannel(channelName: string): Promise<void>;
  getPermissionStatus(): Promise<PushPermissionState>;
  requestPermission(): Promise<PushPermissionState>;
  getDeviceToken(): Promise<string>;
  addTokenListener(listener: (token: string) => void): { remove(): void };
}

function normalizeStatus(status: string): PushPermissionStatus {
  if (status === 'granted') {
    return 'granted';
  }
  if (status === 'undetermined') {
    return 'undetermined';
  }
  return 'denied';
}

/** En primer plano la notificación se muestra como banner y en la lista. */
export function configureForegroundNotificationHandler(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

/**
 * Envoltorio fino de expo-notifications (SDK 58).
 * - En Android crea primero el canal: sin canal, Android 13+ no muestra el
 *   prompt de permiso y getDevicePushTokenAsync no funciona de forma fiable.
 * - getDevicePushTokenAsync devuelve el token FCM nativo, que es el que espera
 *   el backend (Firebase Admin SDK).
 */
export function createExpoPushDeviceClient(): PushDeviceClient {
  return {
    async ensureChannel(channelName) {
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync(REMINDERS_CHANNEL_ID, {
          name: channelName,
          importance: AndroidImportance.MAX,
          vibrationPattern: [0, 250, 250, 250],
        });
      }
    },

    async getPermissionStatus() {
      const permissions = await Notifications.getPermissionsAsync();
      return {
        status: normalizeStatus(permissions.status),
        canAskAgain: permissions.canAskAgain !== false,
      };
    },

    async requestPermission() {
      const permissions = await Notifications.requestPermissionsAsync();
      return {
        status: normalizeStatus(permissions.status),
        canAskAgain: permissions.canAskAgain !== false,
      };
    },

    async getDeviceToken() {
      const token = await Notifications.getDevicePushTokenAsync();
      if (typeof token.data !== 'string' || token.data.length === 0) {
        throw new Error('Token FCM vacío');
      }
      return token.data;
    },

    addTokenListener(listener) {
      const subscription = Notifications.addPushTokenListener((token) => {
        if (typeof token.data === 'string' && token.data.length > 0) {
          listener(token.data);
        }
      });
      return { remove: () => subscription.remove() };
    },
  };
}
