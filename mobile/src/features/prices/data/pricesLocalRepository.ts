import { and, asc, eq, inArray } from 'drizzle-orm';

import type { AppDatabase } from '@/src/core/database/client';
import {
  foodCatalog,
  households,
  products,
  receiptLines,
  receiptStores,
  receipts,
} from '@/src/core/database/schema';
import type { PricesLocalRepository } from '../domain/pricesLocalRepository';
import type {
  PriceFoodRecord,
  PriceProductRecord,
  PriceReceiptLineRecord,
  PriceReceiptRecord,
  PriceStoreRecord,
  PricesLocalSnapshot,
} from '../domain/types';

/**
 * Lectura Drizzle/SQLite para precios. Solo consulta el hogar activo y los
 * tickets con `local_status = 'CONFIRMED'`; no incluye borradores, colas de
 * confirmación, errores ni hogares ajenos. Los productos borrados lógicamente
 * se conservan para resolver su nombre y grupo en el historial.
 */
export function createSqlitePricesLocalRepository(db: AppDatabase): PricesLocalRepository {
  return {
    loadSnapshot(householdId: string): PricesLocalSnapshot {
      const household = db
        .select({ timezone: households.timezone })
        .from(households)
        .where(eq(households.id, householdId))
        .get();

      const receiptRows = db
        .select({
          id: receipts.id,
          householdId: receipts.householdId,
          storeId: receipts.storeId,
          storeName: receipts.storeName,
          purchasedAt: receipts.purchasedAt,
          localStatus: receipts.localStatus,
        })
        .from(receipts)
        .where(and(eq(receipts.householdId, householdId), eq(receipts.localStatus, 'CONFIRMED')))
        .orderBy(asc(receipts.id))
        .all();
      const receiptIds = receiptRows.map((receipt) => receipt.id);

      const lineRows =
        receiptIds.length === 0
          ? []
          : db
              .select({
                id: receiptLines.id,
                receiptId: receiptLines.receiptId,
                matchedProductId: receiptLines.matchedProductId,
                newProductId: receiptLines.newProductId,
                quantityMilli: receiptLines.quantityMilli,
                unit: receiptLines.unit,
                unitPriceCents: receiptLines.unitPriceCents,
                totalPriceCents: receiptLines.totalPriceCents,
              })
              .from(receiptLines)
              .where(inArray(receiptLines.receiptId, receiptIds))
              .orderBy(asc(receiptLines.id))
              .all();

      const storeRows = db
        .select({
          id: receiptStores.id,
          householdId: receiptStores.householdId,
          name: receiptStores.name,
        })
        .from(receiptStores)
        .where(eq(receiptStores.householdId, householdId))
        .orderBy(asc(receiptStores.id))
        .all();

      const productRows = db
        .select({
          id: products.id,
          householdId: products.householdId,
          catalogFoodId: products.catalogFoodId,
          name: products.name,
          foodGroup: products.foodGroup,
          deletedAt: products.deletedAt,
        })
        .from(products)
        .where(eq(products.householdId, householdId))
        .orderBy(asc(products.id))
        .all();

      const foodRows = db
        .select({
          id: foodCatalog.id,
          foodGroup: foodCatalog.foodGroup,
        })
        .from(foodCatalog)
        .orderBy(asc(foodCatalog.id))
        .all();

      return {
        householdId,
        timezone: household?.timezone ?? 'UTC',
        receipts: receiptRows.map((row): PriceReceiptRecord => ({
          id: row.id,
          householdId: row.householdId,
          storeId: row.storeId,
          storeName: row.storeName,
          purchasedAt: row.purchasedAt,
          localStatus: row.localStatus,
        })),
        receiptLines: lineRows.map((row): PriceReceiptLineRecord => ({
          id: row.id,
          receiptId: row.receiptId,
          matchedProductId: row.matchedProductId,
          newProductId: row.newProductId,
          quantityMilli: row.quantityMilli,
          unit: row.unit,
          unitPriceCents: row.unitPriceCents,
          totalPriceCents: row.totalPriceCents,
        })),
        stores: storeRows.map((row): PriceStoreRecord => ({
          id: row.id,
          householdId: row.householdId,
          name: row.name,
        })),
        products: productRows.map((row): PriceProductRecord => ({
          id: row.id,
          householdId: row.householdId,
          catalogFoodId: row.catalogFoodId,
          name: row.name,
          foodGroup: row.foodGroup,
          deletedAt: row.deletedAt,
        })),
        foods: foodRows.map((row): PriceFoodRecord => ({
          id: row.id,
          foodGroup: row.foodGroup,
        })),
      };
    },
  };
}
