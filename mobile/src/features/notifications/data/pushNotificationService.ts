import * as SecureStore from 'expo-secure-store';

import type { DeviceTokenApi } from './deviceTokenApi';
import type { PushDeviceClient, PushPermissionState } from './pushDeviceClient';

export type PushRegistrationResult =
  'registered' | 'permission_denied' | 'permission_undetermined' | 'offline' | 'unavailable';

export interface PushTokenStorage {
  get(): Promise<string | null>;
  set(token: string): Promise<void>;
  clear(): Promise<void>;
  wasPermissionRequested(): Promise<boolean>;
  markPermissionRequested(): Promise<void>;
}

const PUSH_TOKEN_KEY = 'onionseer.pushToken';
const PUSH_PERMISSION_REQUESTED_KEY = 'onionseer.pushPermissionRequested';

export function createSecurePushTokenStorage(): PushTokenStorage {
  return {
    async get() {
      try {
        return await SecureStore.getItemAsync(PUSH_TOKEN_KEY);
      } catch {
        return null;
      }
    },
    async set(token) {
      try {
        await SecureStore.setItemAsync(PUSH_TOKEN_KEY, token);
      } catch {
        // Si el almacén seguro falla, se volverá a registrar en el próximo intento.
      }
    },
    async clear() {
      try {
        await SecureStore.deleteItemAsync(PUSH_TOKEN_KEY);
      } catch {
        // Ignorar: el token local se pierde igualmente al limpiar la sesión.
      }
    },
    async wasPermissionRequested() {
      try {
        return (await SecureStore.getItemAsync(PUSH_PERMISSION_REQUESTED_KEY)) === '1';
      } catch {
        return false;
      }
    },
    async markPermissionRequested() {
      try {
        await SecureStore.setItemAsync(PUSH_PERMISSION_REQUESTED_KEY, '1');
      } catch {
        // Si no se puede guardar, como mucho se volverá a preguntar una vez.
      }
    },
  };
}

export interface PushNotificationServiceOptions {
  api: DeviceTokenApi;
  client: PushDeviceClient;
  storage: PushTokenStorage;
  isOnline: () => Promise<boolean>;
  getChannelName: () => string;
}

/**
 * Ciclo de vida del token FCM:
 * - Pide permiso (solo si está sin decidir) y registra el token una vez concedido.
 * - Si cambia el token, da de baja el anterior (mejor esfuerzo) y registra el nuevo.
 * - Sin permiso, sin red o sin configuración FCM no falla ni bloquea la app.
 * - Al cerrar sesión intenta la baja en servidor mientras la sesión aún es válida
 *   y siempre limpia el token local.
 */
export class PushNotificationService {
  private readonly api: DeviceTokenApi;
  private readonly client: PushDeviceClient;
  private readonly storage: PushTokenStorage;
  private readonly isOnline: () => Promise<boolean>;
  private readonly getChannelName: () => string;
  private inFlight: Promise<PushRegistrationResult> | null = null;

  constructor(options: PushNotificationServiceOptions) {
    this.api = options.api;
    this.client = options.client;
    this.storage = options.storage;
    this.isOnline = options.isOnline;
    this.getChannelName = options.getChannelName;
  }

  syncRegistration(): Promise<PushRegistrationResult> {
    if (this.inFlight) {
      return this.inFlight;
    }
    const promise = this.runRegistration().finally(() => {
      if (this.inFlight === promise) {
        this.inFlight = null;
      }
    });
    this.inFlight = promise;
    return promise;
  }

  private async runRegistration(): Promise<PushRegistrationResult> {
    try {
      await this.client.ensureChannel(this.getChannelName());
    } catch {
      return 'unavailable';
    }

    let permission: PushPermissionState;
    try {
      permission = await this.client.getPermissionStatus();
      if (permission.status !== 'granted') {
        // En Android 13+ sin permiso concedido, getPermissionsAsync puede devolver
        // 'denied' con canAskAgain=true aunque nunca se haya preguntado. Solo se
        // pide una vez por instalación para no insistir si el usuario lo deniega.
        const alreadyRequested = await this.storage.wasPermissionRequested();
        if (!alreadyRequested && permission.canAskAgain) {
          permission = await this.client.requestPermission();
          await this.storage.markPermissionRequested();
        }
      }
    } catch {
      return 'unavailable';
    }
    if (permission.status !== 'granted') {
      return permission.status === 'undetermined' ? 'permission_undetermined' : 'permission_denied';
    }

    if (!(await this.safeIsOnline())) {
      return 'offline';
    }

    let token: string;
    try {
      token = await this.client.getDeviceToken();
    } catch {
      // Falta google-services.json o el servicio FCM no está disponible en este build.
      return 'unavailable';
    }
    return this.registerTokenInternal(token);
  }

  async registerToken(token: string): Promise<PushRegistrationResult> {
    if (!(await this.safeIsOnline())) {
      return 'offline';
    }
    return this.registerTokenInternal(token);
  }

  private async registerTokenInternal(token: string): Promise<PushRegistrationResult> {
    try {
      const previous = await this.storage.get();
      if (previous && previous !== token) {
        try {
          await this.api.unregister(previous);
        } catch {
          // El token anterior probablemente ya no sea válido; no bloquea el nuevo.
        }
      }
      await this.api.register(token);
      await this.storage.set(token);
      return 'registered';
    } catch {
      return 'unavailable';
    }
  }

  addTokenRefreshListener(): { remove(): void } {
    return this.client.addTokenListener((token) => {
      void this.registerToken(token).catch(() => {});
    });
  }

  /** Baja del token mientras la sesión aún es válida (llamado justo antes del logout). */
  async unregisterCurrentDeviceOnLogout(): Promise<void> {
    let token: string | null = null;
    try {
      token = await this.storage.get();
    } catch {
      token = null;
    }
    if (token) {
      try {
        if (await this.safeIsOnline()) {
          await this.api.unregister(token);
        }
      } catch {
        // Sin red o error del servidor: la sesión se cierra igualmente.
      }
    }
    await this.resetLocalRegistration();
  }

  /** Limpia solo el token local (p. ej. sesión caducada o cambio de cuenta). */
  async resetLocalRegistration(): Promise<void> {
    await this.storage.clear();
  }

  private async safeIsOnline(): Promise<boolean> {
    try {
      return await this.isOnline();
    } catch {
      return true;
    }
  }
}
