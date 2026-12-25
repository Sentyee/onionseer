import { and, asc, eq, inArray, isNull } from 'drizzle-orm';

import type { AppDatabase } from '@/src/core/database/client';
import {
  inventoryItems,
  inventoryMovements,
  products,
  shoppingItems,
} from '@/src/core/database/schema';
import {
  itemFromRow,
  itemToRow,
  itemUpdateSet,
  movementToRow,
  productFromRow,
  productToRow,
  productUpdateSet,
} from './mappers';
import {
  shoppingItemFromRow,
  shoppingItemToRow,
  shoppingItemUpdateSet,
} from '@/src/features/shopping/data/mappers';
import type { AppStore } from '@/src/features/shopping/domain/types';
import type { Location, Product } from '@/src/features/inventory/domain/types';

/**
 * Ejecutor de consultas común entre la conexión raíz y una transacción de
 * Drizzle. El store "crudo" no abre transacciones: las abre la capa pública o
 * `runInTransaction`, y así inventario y lista comparten la misma transacción.
 */
export type InventoryQueryExecutor = Pick<AppDatabase, 'select' | 'insert' | 'update' | 'delete'>;

/**
 * Store de inventario+lista sobre un ejecutor concreto (la conexión raíz o,
 * para escrituras atómicas entre módulos, una transacción Drizzle existente).
 */
export function createInventoryStoreForExecutor(exec: InventoryQueryExecutor): AppStore {
  return createRawStore(exec);
}

function createRawStore(exec: InventoryQueryExecutor): AppStore {
  const raw: AppStore = {
    listProducts(householdId) {
      return exec
        .select()
        .from(products)
        .where(and(eq(products.householdId, householdId), isNull(products.deletedAt)))
        .orderBy(asc(products.name))
        .all()
        .map(productFromRow);
    },

    getProduct(householdId, productId) {
      const row = exec
        .select()
        .from(products)
        .where(and(eq(products.householdId, householdId), eq(products.id, productId)))
        .get();
      return row ? productFromRow(row) : null;
    },

    listItems(householdId: string, location: Location) {
      return exec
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
      const row = exec
        .select()
        .from(inventoryItems)
        .where(and(eq(inventoryItems.householdId, householdId), eq(inventoryItems.id, itemId)))
        .get();
      return row ? itemFromRow(row) : null;
    },

    countActiveItems(householdId, productId) {
      return exec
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
      const pendingProducts = exec
        .select({ id: products.id })
        .from(products)
        .where(
          and(
            eq(products.householdId, householdId),
            inArray(products.syncStatus, ['PENDING_UPSERT', 'PENDING_DELETE']),
          ),
        )
        .all().length;
      const pendingItems = exec
        .select({ id: inventoryItems.id })
        .from(inventoryItems)
        .where(
          and(
            eq(inventoryItems.householdId, householdId),
            inArray(inventoryItems.syncStatus, ['PENDING_UPSERT', 'PENDING_DELETE']),
          ),
        )
        .all().length;
      const pendingMovements = exec
        .select({ id: inventoryMovements.id })
        .from(inventoryMovements)
        .where(
          and(
            eq(inventoryMovements.householdId, householdId),
            eq(inventoryMovements.syncStatus, 'PENDING_UPSERT'),
          ),
        )
        .all().length;
      const pendingShopping = exec
        .select({ id: shoppingItems.id })
        .from(shoppingItems)
        .where(
          and(
            eq(shoppingItems.householdId, householdId),
            inArray(shoppingItems.syncStatus, ['PENDING_UPSERT', 'PENDING_DELETE']),
          ),
        )
        .all().length;
      return pendingProducts + pendingItems + pendingMovements + pendingShopping;
    },

    countRejectedChanges(householdId) {
      const rejectedProducts = exec
        .select({ id: products.id })
        .from(products)
        .where(and(eq(products.householdId, householdId), eq(products.syncStatus, 'REJECTED')))
        .all().length;
      const rejectedItems = exec
        .select({ id: inventoryItems.id })
        .from(inventoryItems)
        .where(
          and(
            eq(inventoryItems.householdId, householdId),
            eq(inventoryItems.syncStatus, 'REJECTED'),
          ),
        )
        .all().length;
      const rejectedMovements = exec
        .select({ id: inventoryMovements.id })
        .from(inventoryMovements)
        .where(
          and(
            eq(inventoryMovements.householdId, householdId),
            eq(inventoryMovements.syncStatus, 'REJECTED'),
          ),
        )
        .all().length;
      const rejectedShopping = exec
        .select({ id: shoppingItems.id })
        .from(shoppingItems)
        .where(
          and(eq(shoppingItems.householdId, householdId), eq(shoppingItems.syncStatus, 'REJECTED')),
        )
        .all().length;
      return rejectedProducts + rejectedItems + rejectedMovements + rejectedShopping;
    },

    listShoppingItems(householdId) {
      return exec
        .select()
        .from(shoppingItems)
        .where(eq(shoppingItems.householdId, householdId))
        .orderBy(asc(shoppingItems.createdAt), asc(shoppingItems.id))
        .all()
        .map(shoppingItemFromRow);
    },

    getShoppingItem(householdId, itemId) {
      const row = exec
        .select()
        .from(shoppingItems)
        .where(and(eq(shoppingItems.householdId, householdId), eq(shoppingItems.id, itemId)))
        .get();
      return row ? shoppingItemFromRow(row) : null;
    },

    saveProduct(product: Product) {
      const row = productToRow(product);
      const update = productUpdateSet(product);
      exec
        .insert(products)
        .values(row)
        .onConflictDoUpdate({ target: products.id, set: update })
        .run();
    },

    saveItem(item, movement) {
      exec
        .insert(inventoryItems)
        .values(itemToRow(item))
        .onConflictDoUpdate({ target: inventoryItems.id, set: itemUpdateSet(item) })
        .run();
      if (movement) {
        exec.insert(inventoryMovements).values(movementToRow(movement)).run();
      }
    },

    saveProductAndItem(product: Product, item, movement) {
      exec
        .insert(products)
        .values(productToRow(product))
        .onConflictDoUpdate({ target: products.id, set: productUpdateSet(product) })
        .run();
      exec
        .insert(inventoryItems)
        .values(itemToRow(item))
        .onConflictDoUpdate({ target: inventoryItems.id, set: itemUpdateSet(item) })
        .run();
      if (movement) {
        exec.insert(inventoryMovements).values(movementToRow(movement)).run();
      }
    },

    deleteItemHard(householdId, itemId) {
      // Los movimientos pendientes del lote desaparecen con él; la FK en
      // cascada también lo haría, pero lo hacemos explícito.
      exec
        .delete(inventoryMovements)
        .where(
          and(
            eq(inventoryMovements.householdId, householdId),
            eq(inventoryMovements.itemId, itemId),
          ),
        )
        .run();
      exec
        .delete(inventoryItems)
        .where(and(eq(inventoryItems.householdId, householdId), eq(inventoryItems.id, itemId)))
        .run();
    },

    deleteProductHard(householdId, productId) {
      exec
        .delete(products)
        .where(and(eq(products.householdId, householdId), eq(products.id, productId)))
        .run();
    },

    saveShoppingItem(item) {
      exec
        .insert(shoppingItems)
        .values(shoppingItemToRow(item))
        .onConflictDoUpdate({
          target: shoppingItems.id,
          set: shoppingItemUpdateSet(item),
        })
        .run();
    },

    deleteShoppingItemHard(householdId, itemId) {
      exec
        .delete(shoppingItems)
        .where(and(eq(shoppingItems.householdId, householdId), eq(shoppingItems.id, itemId)))
        .run();
    },

    runInTransaction<T>(_householdId: string, work: (store: AppStore) => T): T {
      return work(raw);
    },
  };
  return raw;
}

/**
 * Implementación del repositorio local sobre SQLite con Drizzle.
 * - Las lecturas nunca tocan la red.
 * - Cada escritura directa es atómica; `runInTransaction` permite agrupar
 *   inventario + lista de la compra (y el recálculo) en una sola transacción.
 */
export function createSqliteInventoryStore(db: AppDatabase): AppStore {
  const top = createRawStore(db);
  const inTransaction = <T>(work: (store: AppStore) => T): T =>
    db.transaction((tx) => work(createRawStore(tx)));

  return {
    listProducts: (householdId) => top.listProducts(householdId),
    getProduct: (householdId, productId) => top.getProduct(householdId, productId),
    listItems: (householdId, location) => top.listItems(householdId, location),
    getItem: (householdId, itemId) => top.getItem(householdId, itemId),
    countActiveItems: (householdId, productId) => top.countActiveItems(householdId, productId),
    countPendingChanges: (householdId) => top.countPendingChanges(householdId),
    countRejectedChanges: (householdId) => top.countRejectedChanges(householdId),
    listShoppingItems: (householdId) => top.listShoppingItems(householdId),
    getShoppingItem: (householdId, itemId) => top.getShoppingItem(householdId, itemId),

    saveProduct: (product) => inTransaction((tx) => tx.saveProduct(product)),
    saveItem: (item, movement) => inTransaction((tx) => tx.saveItem(item, movement)),
    saveProductAndItem: (product, item, movement) =>
      inTransaction((tx) => tx.saveProductAndItem(product, item, movement)),
    deleteItemHard: (householdId, itemId) =>
      inTransaction((tx) => tx.deleteItemHard(householdId, itemId)),
    deleteProductHard: (householdId, productId) =>
      inTransaction((tx) => tx.deleteProductHard(householdId, productId)),
    saveShoppingItem: (item) => inTransaction((tx) => tx.saveShoppingItem(item)),
    deleteShoppingItemHard: (householdId, itemId) =>
      inTransaction((tx) => tx.deleteShoppingItemHard(householdId, itemId)),
    runInTransaction: (_householdId, work) => inTransaction(work),
  };
}
