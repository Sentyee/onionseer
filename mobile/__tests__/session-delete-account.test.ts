import type { AppDatabase } from '@/src/core/database/client';
import { appSettings, households as householdsTable } from '@/src/core/database/schema';
import { ApiError } from '@/src/core/network/apiError';
import { useThemePreferenceStore, writeThemeMode } from '@/src/core/ui/themePreference';
import { useSessionStore } from '@/src/features/auth/data/sessionStore';
import {
  ACTIVE_HOUSEHOLD_KEY,
  setActiveHouseholdId,
  upsertHousehold,
} from '@/src/features/household/data/householdRepository';
import type { Household } from '@/src/features/household/domain/household';
import { createTestSqliteDatabase } from '../test-utils/testSqlite';

const HOUSEHOLD: Household = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Casa',
  currency: 'EUR',
  timezone: 'Europe/Madrid',
  role: 'ADMIN',
  createdAt: '2026-01-01T10:00:00.000Z',
  updatedAt: '2026-01-01T10:00:00.000Z',
};

let mockDb: AppDatabase;
const mockDeleteAccount = jest.fn();
const mockResetLocalRegistration = jest.fn();
const mockTokenClear = jest.fn();
const mockClearSyncRuntimeForSession = jest.fn();

jest.mock('@/src/core/database/client', () => ({
  getDatabase: () => mockDb,
  initializeDatabase: jest.fn(),
}));

jest.mock('@/src/services', () => ({
  getAuthApi: () => ({ deleteAccount: mockDeleteAccount }),
  getPushNotificationService: () => ({
    resetLocalRegistration: mockResetLocalRegistration,
    unregisterCurrentDeviceOnLogout: jest.fn(),
  }),
  getTokenManager: () => ({ clear: mockTokenClear }),
  clearSyncRuntimeForSession: () => mockClearSyncRuntimeForSession(),
  setSessionExpiredHandler: jest.fn(),
}));

function seedAuthenticatedSession(): void {
  mockDb = createTestSqliteDatabase().db;
  upsertHousehold(mockDb, HOUSEHOLD);
  setActiveHouseholdId(mockDb, HOUSEHOLD.id);
  writeThemeMode(mockDb, 'dark');
  useThemePreferenceStore.setState({ mode: 'dark', hydrated: true });
  useSessionStore.setState({
    status: 'authenticated',
    activeHouseholdId: HOUSEHOLD.id,
    dbError: false,
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockDeleteAccount.mockResolvedValue(undefined);
  mockResetLocalRegistration.mockResolvedValue(undefined);
  mockTokenClear.mockResolvedValue(undefined);
});

describe('SessionStore.deleteAccount', () => {
  it('borra en backend y limpia tokens, SQLite, FCM, tema y sesión', async () => {
    seedAuthenticatedSession();

    await useSessionStore.getState().deleteAccount();

    expect(mockDeleteAccount).toHaveBeenCalledTimes(1);
    expect(mockResetLocalRegistration).toHaveBeenCalledTimes(1);
    expect(mockTokenClear).toHaveBeenCalledTimes(1);
    expect(mockClearSyncRuntimeForSession).toHaveBeenCalledTimes(1);

    expect(useSessionStore.getState().status).toBe('anonymous');
    expect(useSessionStore.getState().activeHouseholdId).toBeNull();
    expect(useThemePreferenceStore.getState().mode).toBe('system');
    expect(useThemePreferenceStore.getState().hydrated).toBe(true);
    expect(mockDb.select().from(householdsTable).all()).toEqual([]);
    expect(mockDb.select().from(appSettings).all()).toEqual([]);
  });

  it('ante 409 de único administrador no borra nada local ni cierra sesión', async () => {
    seedAuthenticatedSession();
    mockDeleteAccount.mockRejectedValueOnce(
      new ApiError({ status: 409, code: 'account_delete_conflict' }),
    );

    await expect(useSessionStore.getState().deleteAccount()).rejects.toMatchObject({
      status: 409,
      code: 'account_delete_conflict',
    });

    expect(mockTokenClear).not.toHaveBeenCalled();
    expect(mockResetLocalRegistration).not.toHaveBeenCalled();
    expect(mockClearSyncRuntimeForSession).not.toHaveBeenCalled();
    expect(useSessionStore.getState().status).toBe('authenticated');
    expect(useSessionStore.getState().activeHouseholdId).toBe(HOUSEHOLD.id);
    expect(useThemePreferenceStore.getState().mode).toBe('dark');
    expect(mockDb.select().from(householdsTable).all()).toHaveLength(1);
    expect(mockDb.select().from(appSettings).all()).toEqual(
      expect.arrayContaining([
        { key: ACTIVE_HOUSEHOLD_KEY, value: HOUSEHOLD.id },
        { key: 'theme_mode', value: 'dark' },
      ]),
    );
  });

  it('sin red conserva la sesión y los datos locales', async () => {
    seedAuthenticatedSession();
    mockDeleteAccount.mockRejectedValueOnce(new ApiError({ status: null, code: 'network' }));

    await expect(useSessionStore.getState().deleteAccount()).rejects.toMatchObject({
      status: null,
      code: 'network',
    });

    expect(mockTokenClear).not.toHaveBeenCalled();
    expect(useSessionStore.getState().status).toBe('authenticated');
    expect(mockDb.select().from(householdsTable).all()).toHaveLength(1);
    expect(useThemePreferenceStore.getState().mode).toBe('dark');
  });
});
