import { and, asc, eq, inArray, isNull } from 'drizzle-orm';

import type { AppDatabase } from '@/src/core/database/client';
import { inventoryItems, inventoryMovements, products } from '@/src/core/database/schema';
import {
  itemFromRow,
  itemToRow,
  itemUpdateSet,
  movementToRow,
  productFromRow,
  productToRow,
  productUpdateSet,
} from './mappers';
import type {
  InventoryMovement,
  InventoryStore,
  Location,
  Product,
} from '@/src/features/inventory/domain/types';

/**
 * Implementación del repositorio local sobre SQLite con Drizzle.
 * Todas las escrituras se agrupan en una transacción síncrona y las lecturas
 * nunca tocan la red: las pantallas funcionan igual en modo avión.
 */
export function createSqliteInventoryStore(db: AppDatabase): InventoryStore {
  return {
    listProducts(householdId) {
      return db
        .select()
        .from(products)
        .where(and(eq(products.householdId, householdId), isNull(products.deletedAt)))
        .orderBy(asc(products.name))
        .all()
        .map(productFromRow);
    },

    getProduct(householdId, productId) {
      const row = db
        .select()
        .from(products)
        .where(and(eq(products.householdId, householdId), eq(products.id, productId)))
        .get();
      return row ? productFromRow(row) : null;
    },

    listItems(householdId: string, location: Location) {
      return db
        .select()
        .from(inventoryItems)
        .where(
          and(
            eq(inventoryItems.householdId, householdId),
            eq(inventoryItems.location, location),
            isNull(inventoryItems.deletedAt),
          ),
        )
        .orderBy(asc(inventoryItems.createdAt))
        .all()
        .map(itemFromRow);
    },

    getItem(householdId, itemId) {
      const row = db
        .select()
        .from(inventoryItems)
        .where(and(eq(inventoryItems.householdId, householdId), eq(inventoryItems.id, itemId)))
        .get();
      return row ? itemFromRow(row) : null;
    },

    countActiveItems(householdId, productId) {
      return db
        .select({ id: inventoryItems.id })
        .from(inventoryItems)
        .where(
          and(
            eq(inventoryItems.householdId, householdId),
            eq(inventoryItems.productId, productId),
            isNull(inventoryItems.deletedAt),
          ),
        )
        .all().length;
    },

    countPendingChanges(householdId) {
      const pendingProducts = db
        .select({ id: products.id })
        .from(products)
        .where(
          and(
            eq(products.householdId, householdId),
            inArray(products.syncStatus, ['PENDING_UPSERT', 'PENDING_DELETE']),
          ),
        )
        .all().length;
      const pendingItems = db
        .select({ id: inventoryItems.id })
        .from(inventoryItems)
        .where(
          and(
            eq(inventoryItems.householdId, householdId),
            inArray(inventoryItems.syncStatus, ['PENDING_UPSERT', 'PENDING_DELETE']),
          ),
        )
        .all().length;
      const pendingMovements = db
        .select({ id: inventoryMovements.id })
        .from(inventoryMovements)
        .where(
          and(
            eq(inventoryMovements.householdId, householdId),
            eq(inventoryMovements.syncStatus, 'PENDING_UPSERT'),
          ),
        )
        .all().length;
      return pendingProducts + pendingItems + pendingMovements;
    },

    countRejectedChanges(householdId) {
      const rejectedProducts = db
        .select({ id: products.id })
        .from(products)
        .where(and(eq(products.householdId, householdId), eq(products.syncStatus, 'REJECTED')))
        .all().length;
      const rejectedItems = db
        .select({ id: inventoryItems.id })
        .from(inventoryItems)
        .where(
          and(
            eq(inventoryItems.householdId, householdId),
            eq(inventoryItems.syncStatus, 'REJECTED'),
          ),
        )
        .all().length;
      const rejectedMovements = db
        .select({ id: inventoryMovements.id })
        .from(inventoryMovements)
        .where(
          and(
            eq(inventoryMovements.householdId, householdId),
            eq(inventoryMovements.syncStatus, 'REJECTED'),
          ),
        )
        .all().length;
      return rejectedProducts + rejectedItems + rejectedMovements;
    },

    saveProduct(product: Product) {
      const row = productToRow(product);
      const update = productUpdateSet(product);
      db.transaction((tx) => {
        tx.insert(products)
          .values(row)
          .onConflictDoUpdate({ target: products.id, set: update })
          .run();
      });
    },

    saveItem(item, movement) {
      const itemRow = itemToRow(item);
      const itemSet = itemUpdateSet(item);
      db.transaction((tx) => {
        tx.insert(inventoryItems)
          .values(itemRow)
          .onConflictDoUpdate({ target: inventoryItems.id, set: itemSet })
          .run();
        if (movement) {
          tx.insert(inventoryMovements).values(movementToRow(movement)).run();
        }
      });
    },

    saveProductAndItem(product: Product, item, movement: InventoryMovement | null) {
      const productRow = productToRow(product);
      const productSet = productUpdateSet(product);
      const itemRow = itemToRow(item);
      const itemSet = itemUpdateSet(item);
      db.transaction((tx) => {
        tx.insert(products)
          .values(productRow)
          .onConflictDoUpdate({ target: products.id, set: productSet })
          .run();
        tx.insert(inventoryItems)
          .values(itemRow)
          .onConflictDoUpdate({ target: inventoryItems.id, set: itemSet })
          .run();
        if (movement) {
          tx.insert(inventoryMovements).values(movementToRow(movement)).run();
        }
      });
    },

    deleteItemHard(householdId, itemId) {
      db.transaction((tx) => {
        // Los movimientos pendientes del lote desaparecen con él; la FK en
        // cascada también lo haría, pero lo hacemos explícito.
        tx.delete(inventoryMovements)
          .where(
            and(
              eq(inventoryMovements.householdId, householdId),
              eq(inventoryMovements.itemId, itemId),
            ),
          )
          .run();
        tx.delete(inventoryItems)
          .where(and(eq(inventoryItems.householdId, householdId), eq(inventoryItems.id, itemId)))
          .run();
      });
    },

    deleteProductHard(householdId, productId) {
      db.transaction((tx) => {
        tx.delete(products)
          .where(and(eq(products.householdId, householdId), eq(products.id, productId)))
          .run();
      });
    },
  };
}
