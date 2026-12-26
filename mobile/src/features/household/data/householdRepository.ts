import { asc, eq, inArray, ne } from 'drizzle-orm';

import type { AppDatabase } from '@/src/core/database/client';
import { appSettings, households as householdsTable } from '@/src/core/database/schema';
import { THEME_MODE_KEY } from '@/src/core/ui/themePreference';
import type { Household } from '@/src/features/household/domain/household';

export const ACTIVE_HOUSEHOLD_KEY = 'active_household_id';

function toHousehold(row: typeof householdsTable.$inferSelect): Household {
  return {
    id: row.id,
    name: row.name,
    currency: row.currency,
    timezone: row.timezone,
    role: row.role,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toRow(household: Household): typeof householdsTable.$inferInsert {
  return {
    id: household.id,
    name: household.name,
    currency: household.currency,
    timezone: household.timezone,
    role: household.role,
    createdAt: household.createdAt,
    updatedAt: household.updatedAt,
  };
}

export function listCachedHouseholds(db: AppDatabase): Household[] {
  return db
    .select()
    .from(householdsTable)
    .orderBy(asc(householdsTable.createdAt), asc(householdsTable.name))
    .all()
    .map(toHousehold);
}

/** Inserta o actualiza un hogar en la caché local. */
export function upsertHousehold(db: AppDatabase, household: Household): void {
  const row = toRow(household);
  db.insert(householdsTable)
    .values(row)
    .onConflictDoUpdate({
      target: householdsTable.id,
      set: {
        name: row.name,
        currency: row.currency,
        timezone: row.timezone,
        role: row.role,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      },
    })
    .run();
}

/**
 * Refresca la caché con la lista completa del servidor:
 * - inserta/actualiza los hogares recibidos,
 * - elimina los que ya no pertenecen al usuario (las FK en cascada limpian su
 *   inventario y su cursor de sync),
 * - olvida el hogar activo si ha desaparecido.
 */
export function replaceHouseholdsCache(db: AppDatabase, remote: readonly Household[]): void {
  db.transaction((tx) => {
    const remoteIds = new Set(remote.map((household) => household.id));
    const existing = tx.select({ id: householdsTable.id }).from(householdsTable).all();
    const removedIds = existing.map((row) => row.id).filter((id) => !remoteIds.has(id));

    if (removedIds.length > 0) {
      tx.delete(householdsTable).where(inArray(householdsTable.id, removedIds)).run();
    }

    for (const household of remote) {
      const row = toRow(household);
      tx.insert(householdsTable)
        .values(row)
        .onConflictDoUpdate({
          target: householdsTable.id,
          set: {
            name: row.name,
            currency: row.currency,
            timezone: row.timezone,
            role: row.role,
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
          },
        })
        .run();
    }

    const active = tx
      .select({ value: appSettings.value })
      .from(appSettings)
      .where(eq(appSettings.key, ACTIVE_HOUSEHOLD_KEY))
      .get();
    if (active && !remoteIds.has(active.value)) {
      tx.delete(appSettings).where(eq(appSettings.key, ACTIVE_HOUSEHOLD_KEY)).run();
    }
  });
}

/** Lee el hogar activo guardado; devuelve null si no existe o ya no está cacheado. */
export function getActiveHouseholdId(db: AppDatabase): string | null {
  const setting = db
    .select({ value: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, ACTIVE_HOUSEHOLD_KEY))
    .get();
  if (!setting) {
    return null;
  }
  const cached = db
    .select({ id: householdsTable.id })
    .from(householdsTable)
    .where(eq(householdsTable.id, setting.value))
    .get();
  if (!cached) {
    db.delete(appSettings).where(eq(appSettings.key, ACTIVE_HOUSEHOLD_KEY)).run();
    return null;
  }
  return setting.value;
}

/** Marca un hogar cacheado como activo. Devuelve false si no está en la caché. */
export function setActiveHouseholdId(db: AppDatabase, householdId: string): boolean {
  const cached = db
    .select({ id: householdsTable.id })
    .from(householdsTable)
    .where(eq(householdsTable.id, householdId))
    .get();
  if (!cached) {
    return false;
  }
  db.insert(appSettings)
    .values({ key: ACTIVE_HOUSEHOLD_KEY, value: householdId })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { value: householdId },
    })
    .run();
  return true;
}

export function clearActiveHousehold(db: AppDatabase): void {
  db.delete(appSettings).where(eq(appSettings.key, ACTIVE_HOUSEHOLD_KEY)).run();
}

/**
 * Borra los datos locales del usuario (logout o sesión caducada). El catálogo
 * global de solo lectura se conserva y la preferencia de apariencia del
 * dispositivo (`theme_mode`) se mantiene; el borrado de cuenta la limpia aparte.
 */
export function clearLocalData(db: AppDatabase): void {
  db.transaction((tx) => {
    tx.delete(appSettings).where(ne(appSettings.key, THEME_MODE_KEY)).run();
    // Las FK ON DELETE CASCADE limpian sync_state, productos, lotes y movimientos.
    tx.delete(householdsTable).run();
  });
}
