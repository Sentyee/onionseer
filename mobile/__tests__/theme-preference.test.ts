import { appSettings } from '@/src/core/database/schema';
import {
  deleteThemeMode,
  parseThemeMode,
  readThemeMode,
  resolveColorScheme,
  useThemePreferenceStore,
  writeThemeMode,
  THEME_MODE_KEY,
} from '@/src/core/ui/themePreference';
import { clearLocalData } from '@/src/features/household/data/householdRepository';
import { createTestSqliteDatabase } from '../test-utils/testSqlite';

describe('tema: lógica pura', () => {
  it('normaliza valores guardados y cae a system ante ausentes o desconocidos', () => {
    expect(parseThemeMode(undefined)).toBe('system');
    expect(parseThemeMode(null)).toBe('system');
    expect(parseThemeMode('')).toBe('system');
    expect(parseThemeMode('auto')).toBe('system');
    expect(parseThemeMode('system')).toBe('system');
    expect(parseThemeMode('light')).toBe('light');
    expect(parseThemeMode('dark')).toBe('dark');
  });

  it('resuelve claro/oscuro/system con el esquema del sistema', () => {
    expect(resolveColorScheme('light', 'dark')).toBe('light');
    expect(resolveColorScheme('dark', 'light')).toBe('dark');
    expect(resolveColorScheme('system', 'dark')).toBe('dark');
    expect(resolveColorScheme('system', 'light')).toBe('light');
    expect(resolveColorScheme('system', null)).toBe('light');
    expect(resolveColorScheme('system', undefined)).toBe('light');
  });
});

describe('tema: persistencia en app_settings', () => {
  beforeEach(() => {
    useThemePreferenceStore.getState().reset();
  });

  it('escribe, lee y borra theme_mode; valor corrupto cae a system', () => {
    const { db } = createTestSqliteDatabase();
    expect(readThemeMode(db)).toBe('system');

    writeThemeMode(db, 'dark');
    expect(readThemeMode(db)).toBe('dark');

    writeThemeMode(db, 'light');
    expect(readThemeMode(db)).toBe('light');

    db.insert(appSettings)
      .values({ key: THEME_MODE_KEY, value: 'neon' })
      .onConflictDoUpdate({ target: appSettings.key, set: { value: 'neon' } })
      .run();
    expect(readThemeMode(db)).toBe('system');

    deleteThemeMode(db);
    expect(readThemeMode(db)).toBe('system');
  });

  it('la preferencia sobrevive a un reinicio lógico de la app', () => {
    const { db } = createTestSqliteDatabase();
    writeThemeMode(db, 'dark');

    // Simula proceso nuevo: estado en memoria vacío y rehidratación desde SQLite.
    useThemePreferenceStore.setState({ mode: 'system', hydrated: false });
    expect(useThemePreferenceStore.getState().mode).toBe('system');
    expect(useThemePreferenceStore.getState().hydrated).toBe(false);

    useThemePreferenceStore.getState().hydrate(db);
    expect(useThemePreferenceStore.getState().mode).toBe('dark');
    expect(useThemePreferenceStore.getState().hydrated).toBe(true);
  });

  it('hidrata con system si no hay base o falla la lectura', () => {
    useThemePreferenceStore.getState().hydrate(null);
    expect(useThemePreferenceStore.getState().mode).toBe('system');
    expect(useThemePreferenceStore.getState().hydrated).toBe(true);

    useThemePreferenceStore.setState({ mode: 'dark', hydrated: false });
    const broken = {
      select: () => {
        throw new Error('sin base');
      },
    };
    useThemePreferenceStore.getState().hydrate(broken as never);
    expect(useThemePreferenceStore.getState().mode).toBe('system');
    expect(useThemePreferenceStore.getState().hydrated).toBe(true);
  });

  it('clearLocalData conserva theme_mode y borra el resto de ajustes locales', () => {
    const { db } = createTestSqliteDatabase();
    writeThemeMode(db, 'dark');
    db.insert(appSettings)
      .values([
        { key: 'active_household_id', value: 'h1' },
        { key: 'nutrition_targets', value: '{}' },
      ])
      .run();

    clearLocalData(db);

    const rows = db.select().from(appSettings).all();
    expect(rows).toEqual([{ key: THEME_MODE_KEY, value: 'dark' }]);
    expect(readThemeMode(db)).toBe('dark');
  });
});
