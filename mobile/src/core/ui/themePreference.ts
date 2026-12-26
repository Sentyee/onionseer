import { eq } from 'drizzle-orm';
import { create } from 'zustand';

import type { AppDatabase } from '@/src/core/database/client';
import { appSettings } from '@/src/core/database/schema';

export const THEME_MODE_KEY = 'theme_mode';
export const THEME_MODES = ['system', 'light', 'dark'] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

/** Normaliza el valor guardado; cualquier valor ausente o desconocido cae a `system`. */
export function parseThemeMode(value: string | null | undefined): ThemeMode {
  return value === 'light' || value === 'dark' ? value : 'system';
}

/** Resuelve el esquema final de color según la preferencia explícita y el sistema. */
export function resolveColorScheme(
  mode: ThemeMode,
  systemScheme: 'light' | 'dark' | null | undefined,
): 'light' | 'dark' {
  if (mode === 'light') {
    return 'light';
  }
  if (mode === 'dark') {
    return 'dark';
  }
  return systemScheme === 'dark' ? 'dark' : 'light';
}

export function readThemeMode(db: AppDatabase): ThemeMode {
  const row = db
    .select({ value: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, THEME_MODE_KEY))
    .get();
  return parseThemeMode(row?.value);
}

export function writeThemeMode(db: AppDatabase, mode: ThemeMode): void {
  db.insert(appSettings)
    .values({ key: THEME_MODE_KEY, value: mode })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { value: mode },
    })
    .run();
}

export function deleteThemeMode(db: AppDatabase): void {
  db.delete(appSettings).where(eq(appSettings.key, THEME_MODE_KEY)).run();
}

export interface ThemePreferenceState {
  mode: ThemeMode;
  hydrated: boolean;
  /** Lee la preferencia persistida; con `null` o error usa `system`. */
  hydrate(db: AppDatabase | null): void;
  setMode(mode: ThemeMode): void;
  reset(): void;
}

/**
 * Preferencia de apariencia de la app. El layout raíz la hidrata una vez que
 * SQLite está listo y la aplica a Paper/StatusBar; Ajustes la cambia en caliente.
 */
export const useThemePreferenceStore = create<ThemePreferenceState>((set) => ({
  mode: 'system',
  hydrated: false,

  hydrate(db) {
    if (!db) {
      set({ mode: 'system', hydrated: true });
      return;
    }
    try {
      set({ mode: readThemeMode(db), hydrated: true });
    } catch {
      set({ mode: 'system', hydrated: true });
    }
  },

  setMode(mode) {
    set({ mode, hydrated: true });
  },

  reset() {
    set({ mode: 'system', hydrated: true });
  },
}));
