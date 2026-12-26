import { create } from 'zustand';

import { getDatabase, initializeDatabase, type AppDatabase } from '@/src/core/database/client';
import { isOnlineNow } from '@/src/core/network/connectivity';
import { getCurrentLanguage } from '@/src/core/i18n';
import { RefreshUnavailableError, SessionExpiredError } from '@/src/core/network/tokenManager';
import { deleteThemeMode, useThemePreferenceStore } from '@/src/core/ui/themePreference';
import {
  clearLocalData,
  getActiveHouseholdId,
  setActiveHouseholdId,
} from '@/src/features/household/data/householdRepository';
import {
  clearSyncRuntimeForSession,
  getAuthApi,
  getPushNotificationService,
  getTokenManager,
  setSessionExpiredHandler,
} from '@/src/services';

export type SessionStatus = 'loading' | 'anonymous' | 'authenticated';

export interface RegisterValues {
  email: string;
  password: string;
  displayName: string;
}

export interface SessionState {
  status: SessionStatus;
  activeHouseholdId: string | null;
  dbError: boolean;
  bootstrap(): Promise<void>;
  login(email: string, password: string): Promise<void>;
  register(values: RegisterValues): Promise<void>;
  logout(): Promise<void>;
  deleteAccount(): Promise<void>;
  selectHousehold(householdId: string): boolean;
  syncActiveHousehold(): void;
  expireSession(): Promise<void>;
}

let expiringPromise: Promise<void> | null = null;

function safeClearLocalData(db: AppDatabase): void {
  try {
    clearLocalData(db);
  } catch {
    // La base local podría no estar inicializada (dbError); no bloqueamos la sesión.
  }
}

async function resetPushRegistrationSafely(): Promise<void> {
  try {
    await getPushNotificationService().resetLocalRegistration();
  } catch {
    // El servicio puede no estar disponible en tests o si la base local falló.
  }
}

export const useSessionStore = create<SessionState>((set) => ({
  status: 'loading',
  activeHouseholdId: null,
  dbError: false,

  async bootstrap() {
    set({ status: 'loading', dbError: false });

    let db: AppDatabase;
    try {
      db = await initializeDatabase();
    } catch {
      set({ status: 'anonymous', activeHouseholdId: null, dbError: true });
      return;
    }

    try {
      const manager = getTokenManager();
      const stored = await manager.load();
      if (!stored) {
        set({ status: 'anonymous', activeHouseholdId: null });
        return;
      }

      if (!manager.hasFreshAccessToken() && (await isOnlineNow())) {
        try {
          await manager.refresh();
        } catch (error) {
          if (error instanceof SessionExpiredError) {
            clearSyncRuntimeForSession();
            safeClearLocalData(db);
            set({ status: 'anonymous', activeHouseholdId: null });
            return;
          }
          if (!(error instanceof RefreshUnavailableError)) {
            throw error;
          }
          // Sin red o servidor caído: conservamos la sesión local para poder
          // entrar con los hogares cacheados. Se renovará al volver la red.
        }
      }

      const active = getActiveHouseholdId(db);
      set({ status: 'authenticated', activeHouseholdId: active });
    } catch {
      // Si falla el almacén seguro no podemos autenticar: pedimos login.
      set({ status: 'anonymous', activeHouseholdId: null });
    }
  },

  async login(email, password) {
    const pair = await getAuthApi().login({ email: email.trim(), password });
    const manager = getTokenManager();
    await manager.setTokens(pair);
    const db = getDatabase();
    // Una sesión nueva nunca debe heredar datos locales de otra cuenta.
    clearSyncRuntimeForSession();
    clearLocalData(db);
    await resetPushRegistrationSafely();
    set({ status: 'authenticated', activeHouseholdId: null });
  },

  async register(values) {
    const pair = await getAuthApi().register({
      email: values.email.trim(),
      password: values.password,
      displayName: values.displayName.trim(),
      locale: getCurrentLanguage(),
    });
    const manager = getTokenManager();
    await manager.setTokens(pair);
    const db = getDatabase();
    clearSyncRuntimeForSession();
    clearLocalData(db);
    await resetPushRegistrationSafely();
    set({ status: 'authenticated', activeHouseholdId: null });
  },

  async logout() {
    try {
      // Se da de baja el token FCM mientras la sesión aún es válida.
      await getPushNotificationService().unregisterCurrentDeviceOnLogout();
    } catch {
      // Si falla (sin red o servicio no disponible), el logout continúa.
    }
    const manager = getTokenManager();
    const refreshToken = await manager.getRefreshToken();
    if (refreshToken) {
      try {
        await getAuthApi().logout(refreshToken);
      } catch {
        // Sin red no se puede revocar en el servidor; cerramos sesión igualmente.
      }
    }
    await manager.clear();
    clearSyncRuntimeForSession();
    safeClearLocalData(getDatabase());
    set({ status: 'anonymous', activeHouseholdId: null });
  },

  async deleteAccount() {
    // Si el backend rechaza (409 por único admin, sin red, etc.) no se toca nada local.
    await getAuthApi().deleteAccount();
    const manager = getTokenManager();
    const db = getDatabase();
    await resetPushRegistrationSafely();
    await manager.clear();
    clearSyncRuntimeForSession();
    safeClearLocalData(db);
    try {
      deleteThemeMode(db);
    } catch {
      // La base local podría no estar operativa; el estado en memoria se reinicia igualmente.
    }
    useThemePreferenceStore.getState().reset();
    set({ status: 'anonymous', activeHouseholdId: null });
  },

  selectHousehold(householdId) {
    const ok = setActiveHouseholdId(getDatabase(), householdId);
    if (ok) {
      set({ activeHouseholdId: householdId });
    }
    return ok;
  },

  syncActiveHousehold() {
    set({ activeHouseholdId: getActiveHouseholdId(getDatabase()) });
  },

  expireSession() {
    if (expiringPromise) {
      return expiringPromise;
    }
    const run = async () => {
      await getTokenManager().clear();
      clearSyncRuntimeForSession();
      safeClearLocalData(getDatabase());
      await resetPushRegistrationSafely();
      set({ status: 'anonymous', activeHouseholdId: null });
    };
    expiringPromise = run().finally(() => {
      expiringPromise = null;
    });
    return expiringPromise;
  },
}));

// Cuando el ApiClient detecta que el servidor rechazó el refresh, la sesión
// pasa a anónima y se limpian los datos locales.
setSessionExpiredHandler(() => {
  void useSessionStore.getState().expireSession();
});
