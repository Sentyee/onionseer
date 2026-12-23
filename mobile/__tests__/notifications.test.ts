import * as Notifications from 'expo-notifications';

import type { ApiClient } from '@/src/core/network/apiClient';
import { createDeviceTokenApi } from '@/src/features/notifications/data/deviceTokenApi';
import { createNotificationPreferencesApi } from '@/src/features/notifications/data/notificationPreferencesApi';
import {
  configureForegroundNotificationHandler,
  createExpoPushDeviceClient,
  type PushDeviceClient,
  type PushPermissionStatus,
} from '@/src/features/notifications/data/pushDeviceClient';
import type { PushPermissionState } from '@/src/features/notifications/data/pushDeviceClient';
import {
  PushNotificationService,
  type PushTokenStorage,
} from '@/src/features/notifications/data/pushNotificationService';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  notificationPreferencesToForm,
  parseNotificationPreferences,
  validateNotificationPreferencesForm,
} from '@/src/features/notifications/domain/notificationPreferences';

function stubClient(request: jest.Mock): ApiClient {
  return { request } as unknown as ApiClient;
}

describe('dominio de preferencias de notificación', () => {
  it('parsea respuestas válidas y rechaza valores fuera de rango o formato', () => {
    expect(parseNotificationPreferences(DEFAULT_NOTIFICATION_PREFERENCES)).toEqual(
      DEFAULT_NOTIFICATION_PREFERENCES,
    );
    expect(
      parseNotificationPreferences({
        daysBeforeDefault: 1,
        dailySummary: true,
        summaryTime: '23:59',
      }),
    ).toEqual({ daysBeforeDefault: 1, dailySummary: true, summaryTime: '23:59' });

    expect(() =>
      parseNotificationPreferences({ ...DEFAULT_NOTIFICATION_PREFERENCES, daysBeforeDefault: 0 }),
    ).toThrow();
    expect(() =>
      parseNotificationPreferences({ ...DEFAULT_NOTIFICATION_PREFERENCES, daysBeforeDefault: 31 }),
    ).toThrow();
    expect(() =>
      parseNotificationPreferences({
        ...DEFAULT_NOTIFICATION_PREFERENCES,
        daysBeforeDefault: 2.5,
      }),
    ).toThrow();
    expect(() =>
      parseNotificationPreferences({ ...DEFAULT_NOTIFICATION_PREFERENCES, dailySummary: 'no' }),
    ).toThrow();
    expect(() =>
      parseNotificationPreferences({ ...DEFAULT_NOTIFICATION_PREFERENCES, summaryTime: '24:00' }),
    ).toThrow();
    expect(() =>
      parseNotificationPreferences({ ...DEFAULT_NOTIFICATION_PREFERENCES, summaryTime: '9:00' }),
    ).toThrow();
    expect(() => parseNotificationPreferences(null)).toThrow();
  });

  it('valida el formulario y devuelve claves de error traducibles', () => {
    expect(
      validateNotificationPreferencesForm({
        daysBeforeDefault: '5',
        dailySummary: true,
        summaryTime: '08:30',
      }),
    ).toEqual({
      errors: {},
      value: { daysBeforeDefault: 5, dailySummary: true, summaryTime: '08:30' },
    });

    const invalid = validateNotificationPreferencesForm({
      daysBeforeDefault: '0',
      dailySummary: false,
      summaryTime: '25:00',
    });
    expect(invalid.value).toBeNull();
    expect(invalid.errors).toEqual({
      daysBeforeDefault: 'notifications.preferences.validation.daysInvalid',
      summaryTime: 'notifications.preferences.validation.timeInvalid',
    });

    const notInteger = validateNotificationPreferencesForm({
      daysBeforeDefault: '2.5',
      dailySummary: false,
      summaryTime: '09:00',
    });
    expect(notInteger.value).toBeNull();
    expect(notInteger.errors.daysBeforeDefault).toBe(
      'notifications.preferences.validation.daysInvalid',
    );

    expect(
      notificationPreferencesToForm({
        daysBeforeDefault: 5,
        dailySummary: true,
        summaryTime: '08:30',
      }),
    ).toEqual({ daysBeforeDefault: '5', dailySummary: true, summaryTime: '08:30' });
  });
});

describe('API de preferencias y dispositivos', () => {
  it('preferencias usan GET/PUT del hogar y validan la respuesta', async () => {
    const request = jest.fn(async () => ({
      daysBeforeDefault: 5,
      dailySummary: true,
      summaryTime: '08:30',
    }));
    const api = createNotificationPreferencesApi(stubClient(request));

    await expect(api.get('h-1')).resolves.toEqual({
      daysBeforeDefault: 5,
      dailySummary: true,
      summaryTime: '08:30',
    });
    expect(request).toHaveBeenNthCalledWith(1, '/households/h-1/notification-preferences');

    const prefs = { daysBeforeDefault: 5, dailySummary: true, summaryTime: '08:30' };
    await expect(api.save('h/1', prefs)).resolves.toEqual(prefs);
    expect(request).toHaveBeenNthCalledWith(2, '/households/h%2F1/notification-preferences', {
      method: 'PUT',
      body: prefs,
      statusCodes: { 400: 'validation' },
    });

    const invalid = createNotificationPreferencesApi(stubClient(jest.fn(async () => ({ a: 1 }))));
    await expect(invalid.get('h-1')).rejects.toThrow();
  });

  it('dispositivos registran con POST y dan de baja con DELETE enviando el token', async () => {
    const request = jest.fn(async () => null);
    const api = createDeviceTokenApi(stubClient(request));

    await api.register('fcm-1');
    expect(request).toHaveBeenNthCalledWith(1, '/users/me/devices', {
      method: 'POST',
      body: { fcmToken: 'fcm-1' },
      statusCodes: { 400: 'validation' },
    });

    await api.unregister('fcm-1');
    expect(request).toHaveBeenNthCalledWith(2, '/users/me/devices', {
      method: 'DELETE',
      body: { fcmToken: 'fcm-1' },
      statusCodes: { 400: 'validation' },
    });
  });
});

describe('PushNotificationService', () => {
  function setup(options?: {
    permission?: PushPermissionStatus;
    permissionCanAskAgain?: boolean;
    afterRequest?: PushPermissionStatus;
    afterRequestCanAskAgain?: boolean;
    permissionRequested?: boolean;
    online?: boolean;
    token?: string;
    tokenError?: boolean;
    stored?: string | null;
  }) {
    const api = {
      register: jest.fn(async (_token: string) => {}),
      unregister: jest.fn(async (_token: string) => {}),
    };
    const listeners: Array<(token: string) => void> = [];
    const removeListener = jest.fn();
    const permissionState = (
      status: PushPermissionStatus,
      canAskAgain = true,
    ): PushPermissionState => ({ status, canAskAgain });
    const client: PushDeviceClient = {
      ensureChannel: jest.fn(async (_name: string) => {}),
      getPermissionStatus: jest.fn(async (): Promise<PushPermissionState> =>
        permissionState(options?.permission ?? 'granted', options?.permissionCanAskAgain ?? true),
      ),
      requestPermission: jest.fn(async (): Promise<PushPermissionState> =>
        permissionState(
          options?.afterRequest ?? 'granted',
          options?.afterRequestCanAskAgain ?? true,
        ),
      ),
      getDeviceToken: jest.fn(async () => {
        if (options?.tokenError) {
          throw new Error('FCM no disponible');
        }
        return options?.token ?? 'token-1';
      }),
      addTokenListener: jest.fn((listener: (token: string) => void) => {
        listeners.push(listener);
        return { remove: removeListener };
      }),
    };
    let stored: string | null = options?.stored ?? null;
    let permissionRequested = options?.permissionRequested ?? false;
    const storage: PushTokenStorage = {
      get: jest.fn(async () => stored),
      set: jest.fn(async (token: string) => {
        stored = token;
      }),
      clear: jest.fn(async () => {
        stored = null;
      }),
      wasPermissionRequested: jest.fn(async () => permissionRequested),
      markPermissionRequested: jest.fn(async () => {
        permissionRequested = true;
      }),
    };
    const isOnline = jest.fn(async () => options?.online ?? true);
    const service = new PushNotificationService({
      api,
      client,
      storage,
      isOnline,
      getChannelName: () => 'Recordatorios de caducidad',
    });
    return {
      api,
      client,
      storage,
      service,
      listeners,
      removeListener,
      isOnline,
      getStored: () => stored,
      setStored: (value: string | null) => {
        stored = value;
      },
    };
  }

  it('pide permiso si está sin decidir, crea el canal y registra el token FCM', async () => {
    const ctx = setup({ permission: 'undetermined', afterRequest: 'granted', token: 'fcm-abc' });

    await expect(ctx.service.syncRegistration()).resolves.toBe('registered');

    expect(ctx.client.ensureChannel).toHaveBeenCalledWith('Recordatorios de caducidad');
    expect(ctx.client.getPermissionStatus).toHaveBeenCalled();
    expect(ctx.client.requestPermission).toHaveBeenCalled();
    expect(ctx.client.getDeviceToken).toHaveBeenCalled();
    expect(ctx.api.register).toHaveBeenCalledWith('fcm-abc');
    expect(ctx.api.unregister).not.toHaveBeenCalled();
    expect(ctx.storage.set).toHaveBeenCalledWith('fcm-abc');
    expect(ctx.getStored()).toBe('fcm-abc');
  });

  it('si el permiso ya está concedido no vuelve a preguntar y re-registra el mismo token', async () => {
    const ctx = setup({ permission: 'granted', token: 'token-1', stored: 'token-1' });

    await expect(ctx.service.syncRegistration()).resolves.toBe('registered');

    expect(ctx.client.requestPermission).not.toHaveBeenCalled();
    expect(ctx.api.register).toHaveBeenCalledWith('token-1');
    expect(ctx.api.unregister).not.toHaveBeenCalled();
  });

  it('en Android 13+ pide permiso aunque getPermissionsAsync devuelva denied con canAskAgain', async () => {
    const ctx = setup({
      permission: 'denied',
      permissionCanAskAgain: true,
      afterRequest: 'granted',
      token: 'fcm-abc',
    });

    await expect(ctx.service.syncRegistration()).resolves.toBe('registered');

    expect(ctx.client.requestPermission).toHaveBeenCalledTimes(1);
    expect(ctx.storage.markPermissionRequested).toHaveBeenCalled();
    expect(ctx.api.register).toHaveBeenCalledWith('fcm-abc');
    expect(ctx.getStored()).toBe('fcm-abc');
  });

  it('sin permiso no registra token y no insiste si ya se preguntó', async () => {
    const denied = setup({ permission: 'denied', permissionCanAskAgain: false });
    await expect(denied.service.syncRegistration()).resolves.toBe('permission_denied');
    expect(denied.client.requestPermission).not.toHaveBeenCalled();
    expect(denied.client.getDeviceToken).not.toHaveBeenCalled();
    expect(denied.api.register).not.toHaveBeenCalled();

    const askedBefore = setup({ permission: 'denied', permissionRequested: true });
    await expect(askedBefore.service.syncRegistration()).resolves.toBe('permission_denied');
    expect(askedBefore.client.requestPermission).not.toHaveBeenCalled();
    expect(askedBefore.api.register).not.toHaveBeenCalled();

    const justDenied = setup({
      permission: 'denied',
      permissionCanAskAgain: true,
      afterRequest: 'denied',
    });
    await expect(justDenied.service.syncRegistration()).resolves.toBe('permission_denied');
    expect(justDenied.client.requestPermission).toHaveBeenCalledTimes(1);
    expect(justDenied.storage.markPermissionRequested).toHaveBeenCalled();
    expect(justDenied.api.register).not.toHaveBeenCalled();

    const undetermined = setup({
      permission: 'undetermined',
      afterRequest: 'undetermined',
    });
    await expect(undetermined.service.syncRegistration()).resolves.toBe('permission_undetermined');
    expect(undetermined.client.requestPermission).toHaveBeenCalled();
    expect(undetermined.api.register).not.toHaveBeenCalled();
  });

  it('sin red no obtiene token ni registra; sin token FCM devuelve unavailable', async () => {
    const offline = setup({ online: false });
    await expect(offline.service.syncRegistration()).resolves.toBe('offline');
    expect(offline.client.getDeviceToken).not.toHaveBeenCalled();
    expect(offline.api.register).not.toHaveBeenCalled();

    const noToken = setup({ tokenError: true });
    await expect(noToken.service.syncRegistration()).resolves.toBe('unavailable');
    expect(noToken.api.register).not.toHaveBeenCalled();
  });

  it('al renovarse el token da de baja el anterior (mejor esfuerzo) y registra el nuevo', async () => {
    const ctx = setup({ stored: 'old-token', online: true });

    await expect(ctx.service.registerToken('new-token')).resolves.toBe('registered');

    expect(ctx.api.unregister).toHaveBeenCalledWith('old-token');
    expect(ctx.api.register).toHaveBeenCalledWith('new-token');
    expect(ctx.getStored()).toBe('new-token');

    const failing = setup({ stored: 'old-token', online: true });
    failing.api.unregister.mockRejectedValueOnce(new Error('red'));
    await expect(failing.service.registerToken('new-token')).resolves.toBe('registered');
    expect(failing.api.register).toHaveBeenCalledWith('new-token');
    expect(failing.getStored()).toBe('new-token');
  });

  it('serializa sincronizaciones concurrentes en una sola petición', async () => {
    const ctx = setup({ permission: 'granted' });
    let resolveToken!: (token: string) => void;
    (ctx.client.getDeviceToken as jest.Mock).mockReturnValueOnce(
      new Promise<string>((resolve) => {
        resolveToken = resolve;
      }),
    );

    const first = ctx.service.syncRegistration();
    const second = ctx.service.syncRegistration();
    expect(second).toBe(first);
    resolveToken('token-concurrente');
    await expect(first).resolves.toBe('registered');
    expect(ctx.api.register).toHaveBeenCalledTimes(1);
    expect(ctx.api.register).toHaveBeenCalledWith('token-concurrente');
  });

  it('el listener de renovación registra el nuevo token y se puede quitar', async () => {
    const ctx = setup({ online: true });
    const subscription = ctx.service.addTokenRefreshListener();
    expect(ctx.client.addTokenListener).toHaveBeenCalledTimes(1);

    ctx.listeners[0]('token-rotado');
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(ctx.api.register).toHaveBeenCalledWith('token-rotado');
    expect(ctx.getStored()).toBe('token-rotado');
    subscription.remove();
    expect(ctx.removeListener).toHaveBeenCalled();
  });

  it('al cerrar sesión da de baja el token si hay red y siempre limpia el local', async () => {
    const online = setup({ stored: 'token-logout', online: true });
    await online.service.unregisterCurrentDeviceOnLogout();
    expect(online.api.unregister).toHaveBeenCalledWith('token-logout');
    expect(online.getStored()).toBeNull();

    const offline = setup({ stored: 'token-logout', online: false });
    await offline.service.unregisterCurrentDeviceOnLogout();
    expect(offline.api.unregister).not.toHaveBeenCalled();
    expect(offline.getStored()).toBeNull();

    const failing = setup({ stored: 'token-logout', online: true });
    failing.api.unregister.mockRejectedValueOnce(new Error('servidor'));
    await expect(failing.service.unregisterCurrentDeviceOnLogout()).resolves.toBeUndefined();
    expect(failing.getStored()).toBeNull();
  });
});

describe('cliente nativo de expo-notifications', () => {
  const mockedNotifications = Notifications as jest.Mocked<typeof Notifications>;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('configura el handler de primer plano con banner, lista y sonido', async () => {
    configureForegroundNotificationHandler();
    const handler = mockedNotifications.setNotificationHandler.mock.calls.at(-1)?.[0];
    expect(handler).toBeDefined();
    await expect(handler!.handleNotification({} as never)).resolves.toEqual({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    });
  });

  it('mapea permisos, obtiene el token FCM nativo y reenvía renovaciones', async () => {
    const client = createExpoPushDeviceClient();

    mockedNotifications.getPermissionsAsync.mockResolvedValueOnce({
      status: 'granted',
      canAskAgain: true,
    } as never);
    await expect(client.getPermissionStatus()).resolves.toEqual({
      status: 'granted',
      canAskAgain: true,
    });
    mockedNotifications.getPermissionsAsync.mockResolvedValueOnce({
      status: 'denied',
      canAskAgain: true,
    } as never);
    await expect(client.getPermissionStatus()).resolves.toEqual({
      status: 'denied',
      canAskAgain: true,
    });
    mockedNotifications.getPermissionsAsync.mockResolvedValueOnce({
      status: 'undetermined',
      canAskAgain: false,
    } as never);
    await expect(client.getPermissionStatus()).resolves.toEqual({
      status: 'undetermined',
      canAskAgain: false,
    });

    mockedNotifications.requestPermissionsAsync.mockResolvedValueOnce({
      status: 'granted',
      canAskAgain: true,
    } as never);
    await expect(client.requestPermission()).resolves.toEqual({
      status: 'granted',
      canAskAgain: true,
    });

    mockedNotifications.getDevicePushTokenAsync.mockResolvedValueOnce({
      type: 'android',
      data: 'fcm-nativo',
    });
    await expect(client.getDeviceToken()).resolves.toBe('fcm-nativo');
    mockedNotifications.getDevicePushTokenAsync.mockResolvedValueOnce({
      type: 'android',
      data: '',
    });
    await expect(client.getDeviceToken()).rejects.toThrow();

    let nativeListener: ((token: { data: unknown }) => void) | undefined;
    const remove = jest.fn();
    mockedNotifications.addPushTokenListener.mockImplementationOnce((listener) => {
      nativeListener = listener as (token: { data: unknown }) => void;
      return { remove } as never;
    });
    const received: string[] = [];
    const subscription = client.addTokenListener((token) => received.push(token));
    nativeListener?.({ data: 'fcm-renovado' });
    nativeListener?.({ data: '' });
    expect(received).toEqual(['fcm-renovado']);
    subscription.remove();
    expect(remove).toHaveBeenCalled();
  });
});
