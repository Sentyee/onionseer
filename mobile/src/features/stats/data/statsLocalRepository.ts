import { and, asc, eq, inArray } from 'drizzle-orm';

import type { AppDatabase } from '@/src/core/database/client';
import { inventoryItems, inventoryMovements } from '@/src/core/database/schema';
import { createSqlitePricesLocalRepository } from '@/src/features/prices/data/pricesLocalRepository';
import type { StatsLocalRepository } from '../domain/statsLocalRepository';
import type { StatsLocalSnapshot, WasteItemRecord, WasteMovementRecord } from '../domain/types';

/**
 * Lectura Drizzle/SQLite de solo lectura para estadísticas de desperdicio.
 * Reutiliza la instantánea de precios (tickets CONFIRMED del hogar activo con
 * sus líneas, tiendas, productos incluidos borrados y catálogo) y añade los
 * movimientos CONSUME/DISCARD y los lotes del hogar, también con borrado
 * lógico. No crea tablas ni escribe.
 */
export function createSqliteStatsLocalRepository(db: AppDatabase): StatsLocalRepository {
  const pricesRepository = createSqlitePricesLocalRepository(db);
  return {
    loadSnapshot(householdId: string): StatsLocalSnapshot {
      const prices = pricesRepository.loadSnapshot(householdId);

      const movementRows = db
        .select({
          id: inventoryMovements.id,
          type: inventoryMovements.type,
          quantityDeltaMilli: inventoryMovements.quantityDeltaMilli,
          itemId: inventoryMovements.itemId,
          createdAt: inventoryMovements.createdAt,
        })
        .from(inventoryMovements)
        .where(
          and(
            eq(inventoryMovements.householdId, householdId),
            inArray(inventoryMovements.type, ['CONSUME', 'DISCARD']),
          ),
        )
        .orderBy(asc(inventoryMovements.createdAt), asc(inventoryMovements.id))
        .all();

      const itemRows = db
        .select({
          id: inventoryItems.id,
          productId: inventoryItems.productId,
          unit: inventoryItems.unit,
        })
        .from(inventoryItems)
        .where(eq(inventoryItems.householdId, householdId))
        .orderBy(asc(inventoryItems.id))
        .all();

      return {
        ...prices,
        movements: movementRows.map((row): WasteMovementRecord => ({
          id: row.id,
          type: row.type,
          quantityDeltaMilli: row.quantityDeltaMilli,
          itemId: row.itemId,
          createdAt: row.createdAt,
        })),
        items: itemRows.map((row): WasteItemRecord => ({
          id: row.id,
          productId: row.productId,
          unit: row.unit,
        })),
      };
    },
  };
}
