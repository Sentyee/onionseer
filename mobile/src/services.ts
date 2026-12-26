import * as Crypto from 'expo-crypto';

import { getDatabase, type AppDatabase } from '@/src/core/database/client';
import { getCurrentLanguage, i18n } from '@/src/core/i18n';
import { ApiClient } from '@/src/core/network/apiClient';
import { getApiBaseUrl } from '@/src/core/network/config';
import { isOnlineNow } from '@/src/core/network/connectivity';
import { SecureTokenStorage } from '@/src/core/network/tokenStorage';
import { TokenManager } from '@/src/core/network/tokenManager';
import { createAuthApi, type AuthApi } from '@/src/features/auth/data/authApi';
import { createCatalogApi, type CatalogApi } from '@/src/features/catalog/data/catalogApi';
import { createSqliteCatalogRepository } from '@/src/features/catalog/data/catalogRepository';
import { CatalogSyncService } from '@/src/features/catalog/data/catalogSyncService';
import type { CatalogRepository } from '@/src/features/catalog/domain/catalogRepository';
import { createHouseholdApi, type HouseholdApi } from '@/src/features/household/data/householdApi';
import { listCachedHouseholds } from '@/src/features/household/data/householdRepository';
import { createSqliteInventoryStore } from '@/src/features/inventory/data/inventoryStore';
import {
  withLocalChangeNotifier,
  announceLocalDataChange,
} from '@/src/features/inventory/data/localChangeNotifier';
import { createSyncApi } from '@/src/features/inventory/data/sync/syncApi';
import { SyncEngine } from '@/src/features/inventory/data/sync/syncEngine';
import { createSqliteSyncRepository } from '@/src/features/inventory/data/sync/syncRepository';
import { SyncScheduler } from '@/src/features/inventory/data/sync/syncScheduler';
import { useSyncRuntimeStore } from '@/src/features/inventory/data/sync/syncStateStore';
import type { SyncApi, SyncRepository } from '@/src/features/inventory/data/sync/syncTypes';
import type { InventoryContext } from '@/src/features/inventory/domain/types';
import type { AppStore } from '@/src/features/shopping/domain/types';
import {
  createDeviceTokenApi,
  type DeviceTokenApi,
} from '@/src/features/notifications/data/deviceTokenApi';
import {
  createNotificationPreferencesApi,
  type NotificationPreferencesApi,
} from '@/src/features/notifications/data/notificationPreferencesApi';
import {
  createExpoPushDeviceClient,
  type PushDeviceClient,
} from '@/src/features/notifications/data/pushDeviceClient';
import {
  createSecurePushTokenStorage,
  PushNotificationService,
} from '@/src/features/notifications/data/pushNotificationService';
import { createBarcodeApi, type BarcodeApi } from '@/src/features/scanner/data/barcodeApi';
import { createReceiptApi, type ReceiptApi } from '@/src/features/receipts/data/receiptsApi';
import { createSqliteReceiptConfirmationTransaction } from '@/src/features/receipts/data/receiptConfirmationStore';
import { createSqliteReceiptRepository } from '@/src/features/receipts/data/receiptRepository';
import { ReceiptService } from '@/src/features/receipts/data/receiptService';
import type { ReceiptRepository } from '@/src/features/receipts/domain/receiptRepository';
import { createNutritionApi, type NutritionApi } from '@/src/features/nutrition/data/nutritionApi';
import { createSqliteNutritionLocalRepository } from '@/src/features/nutrition/data/nutritionLocalRepository';
import { createSqliteNutritionTargetsRepository } from '@/src/features/nutrition/data/nutritionTargetsRepository';
import { NutritionTargetsService } from '@/src/features/nutrition/data/nutritionTargetsService';
import type { NutritionLocalRepository } from '@/src/features/nutrition/domain/nutritionLocalRepository';
import type { NutritionTargetsRepository } from '@/src/features/nutrition/domain/nutritionTargetsRepository';
import { createSqlitePricesLocalRepository } from '@/src/features/prices/data/pricesLocalRepository';
import type { PricesLocalRepository } from '@/src/features/prices/domain/pricesLocalRepository';
import { createSqliteStatsLocalRepository } from '@/src/features/stats/data/statsLocalRepository';
import type { StatsLocalRepository } from '@/src/features/stats/domain/statsLocalRepository';

/**
 * Raíz de composición: crea una sola instancia de los servicios de red.
 * Los módulos de core/ no conocen a los de features/; este archivo los une.
 */

let tokenManager: TokenManager | null = null;
let apiClient: ApiClient | null = null;
let authApi: AuthApi | null = null;
let householdApi: HouseholdApi | null = null;
let inventoryStore: AppStore | null = null;
let syncApi: SyncApi | null = null;
let syncRepository: SyncRepository | null = null;
let syncEngine: SyncEngine | null = null;
let syncScheduler: SyncScheduler | null = null;
let catalogApi: CatalogApi | null = null;
let catalogRepository: CatalogRepository | null = null;
let catalogSyncService: CatalogSyncService | null = null;
let barcodeApi: BarcodeApi | null = null;
let receiptApi: ReceiptApi | null = null;
let receiptRepository: ReceiptRepository | null = null;
let receiptService: ReceiptService | null = null;
let nutritionApi: NutritionApi | null = null;
let nutritionTargetsRepository: NutritionTargetsRepository | null = null;
let nutritionTargetsService: NutritionTargetsService | null = null;
let nutritionLocalRepository: NutritionLocalRepository | null = null;
let pricesLocalRepository: PricesLocalRepository | null = null;
let statsLocalRepository: StatsLocalRepository | null = null;
let notificationPreferencesApi: NotificationPreferencesApi | null = null;
let deviceTokenApi: DeviceTokenApi | null = null;
let pushDeviceClient: PushDeviceClient | null = null;
let pushNotificationService: PushNotificationService | null = null;
let sessionExpiredHandler: (() => void) | null = null;

function householdTimezone(householdId: string): string {
  try {
    return (
      listCachedHouseholds(getDatabase()).find((household) => household.id === householdId)
        ?.timezone ?? 'UTC'
    );
  } catch {
    return 'UTC';
  }
}

/** Reloj, UUID y acceso al catálogo/zona del hogar para los casos de uso de inventario. */
export const inventoryContext: InventoryContext = {
  now: () => new Date().toISOString(),
  newId: () => Crypto.randomUUID(),
  catalog: {
    getFood: (foodId) => getCatalogRepository().getFood(foodId),
    listRules: () => getCatalogRepository().listRules(),
  },
  timezoneFor: householdTimezone,
};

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

export function getCatalogApi(): CatalogApi {
  if (!catalogApi) {
    catalogApi = createCatalogApi(getApiClient());
  }
  return catalogApi;
}

export function getCatalogRepository(): CatalogRepository {
  if (!catalogRepository) {
    catalogRepository = createSqliteCatalogRepository(getDatabase());
  }
  return catalogRepository;
}

export function getCatalogSyncService(): CatalogSyncService {
  if (!catalogSyncService) {
    catalogSyncService = new CatalogSyncService({
      api: getCatalogApi(),
      repository: getCatalogRepository(),
      isOnline: isOnlineNow,
    });
  }
  return catalogSyncService;
}

export function getBarcodeApi(): BarcodeApi {
  if (!barcodeApi) {
    barcodeApi = createBarcodeApi(getApiClient());
  }
  return barcodeApi;
}

export function getReceiptApi(): ReceiptApi {
  if (!receiptApi) {
    receiptApi = createReceiptApi(getApiClient());
  }
  return receiptApi;
}

export function getReceiptRepository(): ReceiptRepository {
  if (!receiptRepository) {
    receiptRepository = createSqliteReceiptRepository(getDatabase());
  }
  return receiptRepository;
}

export function getReceiptService(): ReceiptService {
  if (!receiptService) {
    receiptService = new ReceiptService({
      api: getReceiptApi(),
      repository: getReceiptRepository(),
      isOnline: isOnlineNow,
      now: () => new Date().toISOString(),
      newId: () => Crypto.randomUUID(),
      onLocalChange: (householdId) => {
        announceLocalDataChange(householdId);
        // Los lotes creados al confirmar son cambios de inventario pendientes de sync.
        getSyncScheduler().notifyLocalChange(householdId);
      },
      confirmationTransaction: createSqliteReceiptConfirmationTransaction(getDatabase()),
      catalog: getCatalogRepository(),
    });
  }
  return receiptService;
}

export function getNutritionApi(): NutritionApi {
  if (!nutritionApi) {
    nutritionApi = createNutritionApi(getApiClient());
  }
  return nutritionApi;
}

export function getNutritionTargetsRepository(): NutritionTargetsRepository {
  if (!nutritionTargetsRepository) {
    nutritionTargetsRepository = createSqliteNutritionTargetsRepository(getDatabase());
  }
  return nutritionTargetsRepository;
}

export function getNutritionTargetsService(): NutritionTargetsService {
  if (!nutritionTargetsService) {
    nutritionTargetsService = new NutritionTargetsService({
      api: getNutritionApi(),
      repository: getNutritionTargetsRepository(),
      isOnline: isOnlineNow,
    });
  }
  return nutritionTargetsService;
}

/** Lectura local (SQLite) de movimientos, lotes, productos y catálogo para Dieta. */
export function getNutritionLocalRepository(): NutritionLocalRepository {
  if (!nutritionLocalRepository) {
    nutritionLocalRepository = createSqliteNutritionLocalRepository(getDatabase());
  }
  return nutritionLocalRepository;
}

/** Lectura local (SQLite) de tickets confirmados para precios; nunca escribe. */
export function getPricesLocalRepository(): PricesLocalRepository {
  if (!pricesLocalRepository) {
    pricesLocalRepository = createSqlitePricesLocalRepository(getDatabase());
  }
  return pricesLocalRepository;
}

/** Lectura local (SQLite) de movimientos, lotes y tickets confirmados para estadísticas. */
export function getStatsLocalRepository(): StatsLocalRepository {
  if (!statsLocalRepository) {
    statsLocalRepository = createSqliteStatsLocalRepository(getDatabase());
  }
  return statsLocalRepository;
}

export function getNotificationPreferencesApi(): NotificationPreferencesApi {
  if (!notificationPreferencesApi) {
    notificationPreferencesApi = createNotificationPreferencesApi(getApiClient());
  }
  return notificationPreferencesApi;
}

export function getDeviceTokenApi(): DeviceTokenApi {
  if (!deviceTokenApi) {
    deviceTokenApi = createDeviceTokenApi(getApiClient());
  }
  return deviceTokenApi;
}

export function getPushDeviceClient(): PushDeviceClient {
  if (!pushDeviceClient) {
    pushDeviceClient = createExpoPushDeviceClient();
  }
  return pushDeviceClient;
}

export function getPushNotificationService(): PushNotificationService {
  if (!pushNotificationService) {
    pushNotificationService = new PushNotificationService({
      api: getDeviceTokenApi(),
      client: getPushDeviceClient(),
      storage: createSecurePushTokenStorage(),
      isOnline: isOnlineNow,
      getChannelName: () => String(i18n.t('notifications.channelName')),
    });
  }
  return pushNotificationService;
}

export function getAppDatabase(): AppDatabase {
  return getDatabase();
}

/** Repositorio local de inventario (SQLite). Las pantallas nunca lo usan con red. */
export function getInventoryStore(): AppStore {
  if (!inventoryStore) {
    inventoryStore = withLocalChangeNotifier(
      createSqliteInventoryStore(getDatabase()),
      (householdId) => getSyncScheduler().notifyLocalChange(householdId),
    );
  }
  return inventoryStore;
}

export function getSyncApi(): SyncApi {
  if (!syncApi) {
    syncApi = createSyncApi(getApiClient());
  }
  return syncApi;
}

export function getSyncRepository(): SyncRepository {
  if (!syncRepository) {
    syncRepository = createSqliteSyncRepository(getDatabase());
  }
  return syncRepository;
}

export function getSyncEngine(): SyncEngine {
  if (!syncEngine) {
    syncEngine = new SyncEngine({
      repository: getSyncRepository(),
      api: getSyncApi(),
      now: () => inventoryContext.now(),
    });
  }
  return syncEngine;
}

export function getSyncScheduler(): SyncScheduler {
  if (!syncScheduler) {
    syncScheduler = new SyncScheduler({
      engine: getSyncEngine(),
      isOnline: isOnlineNow,
    });
  }
  return syncScheduler;
}

/**
 * Al cerrar/expirar sesión o limpiar datos locales se cancelan los timers
 * pendientes y se olvida el estado visible del motor. Cualquier petición en
 * vuelo descartará su respuesta al comprobar que el hogar ya no existe.
 */
export function clearSyncRuntimeForSession(): void {
  syncScheduler?.cancelAll();
  useSyncRuntimeStore.getState().reset();
}

/** La sesión registra aquí qué hacer cuando el servidor invalida el refresh. */
export function setSessionExpiredHandler(handler: (() => void) | null): void {
  sessionExpiredHandler = handler;
}

/** Solo para tests: descarta las instancias singleton. */
export function resetServicesForTests(): void {
  syncScheduler?.cancelAll();
  tokenManager = null;
  apiClient = null;
  authApi = null;
  householdApi = null;
  catalogApi = null;
  catalogRepository = null;
  catalogSyncService = null;
  barcodeApi = null;
  receiptApi = null;
  receiptRepository = null;
  receiptService = null;
  nutritionApi = null;
  nutritionTargetsRepository = null;
  nutritionTargetsService = null;
  nutritionLocalRepository = null;
  pricesLocalRepository = null;
  statsLocalRepository = null;
  notificationPreferencesApi = null;
  deviceTokenApi = null;
  pushDeviceClient = null;
  pushNotificationService = null;
  inventoryStore = null;
  syncApi = null;
  syncRepository = null;
  syncEngine = null;
  syncScheduler = null;
  sessionExpiredHandler = null;
  useSyncRuntimeStore.getState().reset();
}
