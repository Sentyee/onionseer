import { getDatabase, type AppDatabase } from '@/src/core/database/client';
import { getCurrentLanguage } from '@/src/core/i18n';
import { ApiClient } from '@/src/core/network/apiClient';
import { getApiBaseUrl } from '@/src/core/network/config';
import { SecureTokenStorage } from '@/src/core/network/tokenStorage';
import { TokenManager } from '@/src/core/network/tokenManager';
import { createAuthApi, type AuthApi } from '@/src/features/auth/data/authApi';
import { createHouseholdApi, type HouseholdApi } from '@/src/features/household/data/householdApi';

/**
 * Raíz de composición: crea una sola instancia de los servicios de red.
 * Los módulos de core/ no conocen a los de features/; este archivo los une.
 */

let tokenManager: TokenManager | null = null;
let apiClient: ApiClient | null = null;
let authApi: AuthApi | null = null;
let householdApi: HouseholdApi | null = null;
let sessionExpiredHandler: (() => void) | null = null;

export function getTokenManager(): TokenManager {
  if (!tokenManager) {
    tokenManager = new TokenManager({
      baseUrl: getApiBaseUrl(),
      storage: new SecureTokenStorage(),
    });
  }
  return tokenManager;
}

export function getApiClient(): ApiClient {
  if (!apiClient) {
    apiClient = new ApiClient({
      baseUrl: getApiBaseUrl(),
      tokenManager: getTokenManager(),
      getLocale: getCurrentLanguage,
      onSessionExpired: () => {
        sessionExpiredHandler?.();
      },
    });
  }
  return apiClient;
}

export function getAuthApi(): AuthApi {
  if (!authApi) {
    authApi = createAuthApi(getApiClient());
  }
  return authApi;
}

export function getHouseholdApi(): HouseholdApi {
  if (!householdApi) {
    householdApi = createHouseholdApi(getApiClient());
  }
  return householdApi;
}

export function getAppDatabase(): AppDatabase {
  return getDatabase();
}

/** La sesión registra aquí qué hacer cuando el servidor invalida el refresh. */
export function setSessionExpiredHandler(handler: (() => void) | null): void {
  sessionExpiredHandler = handler;
}

/** Solo para tests: descarta las instancias singleton. */
export function resetServicesForTests(): void {
  tokenManager = null;
  apiClient = null;
  authApi = null;
  householdApi = null;
  sessionExpiredHandler = null;
}
