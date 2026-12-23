import { and, asc, eq, inArray } from 'drizzle-orm';

import type { AppDatabase } from '@/src/core/database/client';
import {
  households,
  inventoryItems,
  inventoryMovements,
  products,
  shoppingItems,
  syncState,
} from '@/src/core/database/schema';
import {
  itemFromRow,
  itemToRow,
  itemUpdateSet,
  movementFromRow,
  movementToRow,
  productFromRow,
  productToRow,
  productUpdateSet,
} from '@/src/features/inventory/data/mappers';
import {
  shoppingItemFromRow,
  shoppingItemToRow,
  shoppingItemUpdateSet,
} from '@/src/features/shopping/data/mappers';
import type {
  InventoryItem,
  InventoryMovement,
  Product,
} from '@/src/features/inventory/domain/types';
import type { ShoppingItem } from '@/src/features/shopping/domain/types';
import type {
  ApplyPullParams,
  PendingSyncChange,
  PullApplySummary,
  PushResultMark,
  SyncRepository,
  SyncState,
} from './syncTypes';

type Tx = Parameters<Parameters<AppDatabase['transaction']>[0]>[0];

function applyProductPushResult(tx: Tx, householdId: string, result: PushResultMark): void {
  const row = tx
    .select()
    .from(products)
    .where(and(eq(products.householdId, householdId), eq(products.id, result.id)))
    .get();
  if (!row) {
    return;
  }
  const expected = result.operation === 'UPSERT' ? 'PENDING_UPSERT' : 'PENDING_DELETE';
  if (row.localRevision !== result.revision || row.syncStatus !== expected) {
    return;
  }
  if (result.status === 'APPLIED') {
    tx.update(products)
      .set({ syncStatus: 'SYNCED', localRevision: 0, rejectedReason: null, everSynced: true })
      .where(and(eq(products.householdId, householdId), eq(products.id, result.id)))
      .run();
  } else {
    tx.update(products)
      .set({ syncStatus: 'REJECTED', rejectedReason: result.reason ?? 'INVALID_PAYLOAD' })
      .where(and(eq(products.householdId, householdId), eq(products.id, result.id)))
      .run();
  }
}

function applyItemPushResult(tx: Tx, householdId: string, result: PushResultMark): void {
  const row = tx
    .select()
    .from(inventoryItems)
    .where(and(eq(inventoryItems.householdId, householdId), eq(inventoryItems.id, result.id)))
    .get();
  if (!row) {
    return;
  }
  const expected = result.operation === 'UPSERT' ? 'PENDING_UPSERT' : 'PENDING_DELETE';
  if (row.localRevision !== result.revision || row.syncStatus !== expected) {
    return;
  }
  if (result.status === 'APPLIED') {
    tx.update(inventoryItems)
      .set({ syncStatus: 'SYNCED', localRevision: 0, rejectedReason: null, everSynced: true })
      .where(and(eq(inventoryItems.householdId, householdId), eq(inventoryItems.id, result.id)))
      .run();
  } else {
    tx.update(inventoryItems)
      .set({ syncStatus: 'REJECTED', rejectedReason: result.reason ?? 'INVALID_PAYLOAD' })
      .where(and(eq(inventoryItems.householdId, householdId), eq(inventoryItems.id, result.id)))
      .run();
  }
}

function applyMovementPushResult(tx: Tx, householdId: string, result: PushResultMark): void {
  const row = tx
    .select()
    .from(inventoryMovements)
    .where(
      and(eq(inventoryMovements.householdId, householdId), eq(inventoryMovements.id, result.id)),
    )
    .get();
  if (!row || row.syncStatus !== 'PENDING_UPSERT') {
    return;
  }
  if (result.status === 'APPLIED') {
    tx.update(inventoryMovements)
      .set({ syncStatus: 'SYNCED', rejectedReason: null })
      .where(
        and(eq(inventoryMovements.householdId, householdId), eq(inventoryMovements.id, result.id)),
      )
      .run();
  } else {
    tx.update(inventoryMovements)
      .set({ syncStatus: 'REJECTED', rejectedReason: result.reason ?? 'INVALID_PAYLOAD' })
      .where(
        and(eq(inventoryMovements.householdId, householdId), eq(inventoryMovements.id, result.id)),
      )
      .run();
  }
}

function applyShoppingPushResult(tx: Tx, householdId: string, result: PushResultMark): void {
  const row = tx
    .select()
    .from(shoppingItems)
    .where(and(eq(shoppingItems.householdId, householdId), eq(shoppingItems.id, result.id)))
    .get();
  if (!row) {
    return;
  }
  const expected = result.operation === 'UPSERT' ? 'PENDING_UPSERT' : 'PENDING_DELETE';
  if (row.localRevision !== result.revision || row.syncStatus !== expected) {
    return;
  }
  if (result.status === 'APPLIED') {
    tx.update(shoppingItems)
      .set({ syncStatus: 'SYNCED', localRevision: 0, rejectedReason: null, everSynced: true })
      .where(and(eq(shoppingItems.householdId, householdId), eq(shoppingItems.id, result.id)))
      .run();
  } else {
    tx.update(shoppingItems)
      .set({ syncStatus: 'REJECTED', rejectedReason: result.reason ?? 'INVALID_PAYLOAD' })
      .where(and(eq(shoppingItems.householdId, householdId), eq(shoppingItems.id, result.id)))
      .run();
  }
}

export function createSqliteSyncRepository(db: AppDatabase): SyncRepository {
  function isHouseholdPresent(householdId: string): boolean {
    const row = db
      .select({ id: households.id })
      .from(households)
      .where(eq(households.id, householdId))
      .get();
    return Boolean(row);
  }

  function getSyncState(householdId: string): SyncState {
    const row = db
      .select({ cursor: syncState.cursor, lastSyncedAt: syncState.lastSyncedAt })
      .from(syncState)
      .where(eq(syncState.householdId, householdId))
      .get();
    return { cursor: row?.cursor ?? null, lastSyncedAt: row?.lastSyncedAt ?? null };
  }

  function saveSyncState(householdId: string, state: SyncState): void {
    if (!isHouseholdPresent(householdId)) {
      return;
    }
    db.insert(syncState)
      .values({
        householdId,
        cursor: state.cursor,
        lastSyncedAt: state.lastSyncedAt,
      })
      .onConflictDoUpdate({
        target: syncState.householdId,
        set: { cursor: state.cursor, lastSyncedAt: state.lastSyncedAt },
      })
      .run();
  }

  return {
    isHouseholdPresent,

    listPendingChanges(householdId) {
      const pendingProducts = db
        .select()
        .from(products)
        .where(
          and(
            eq(products.householdId, householdId),
            inArray(products.syncStatus, ['PENDING_UPSERT', 'PENDING_DELETE']),
          ),
        )
        .orderBy(asc(products.updatedAt), asc(products.id))
        .all()
        .map(productFromRow);
      const pendingItems = db
        .select()
        .from(inventoryItems)
        .where(
          and(
            eq(inventoryItems.householdId, householdId),
            inArray(inventoryItems.syncStatus, ['PENDING_UPSERT', 'PENDING_DELETE']),
          ),
        )
        .orderBy(asc(inventoryItems.updatedAt), asc(inventoryItems.id))
        .all()
        .map(itemFromRow);
      const pendingMovements = db
        .select()
        .from(inventoryMovements)
        .where(
          and(
            eq(inventoryMovements.householdId, householdId),
            eq(inventoryMovements.syncStatus, 'PENDING_UPSERT'),
          ),
        )
        .orderBy(asc(inventoryMovements.createdAt), asc(inventoryMovements.id))
        .all()
        .map(movementFromRow);
      const pendingShopping = db
        .select()
        .from(shoppingItems)
        .where(
          and(
            eq(shoppingItems.householdId, householdId),
            inArray(shoppingItems.syncStatus, ['PENDING_UPSERT', 'PENDING_DELETE']),
          ),
        )
        .orderBy(asc(shoppingItems.updatedAt), asc(shoppingItems.id))
        .all()
        .map(shoppingItemFromRow);

      const result: PendingSyncChange[] = [];
      for (const product of pendingProducts) {
        if (product.syncStatus === 'PENDING_UPSERT') {
          result.push({
            entity: 'product',
            id: product.id,
            operation: 'UPSERT',
            revision: product.localRevision,
            product,
          });
        }
      }
      for (const item of pendingItems) {
        if (item.syncStatus === 'PENDING_UPSERT') {
          result.push({
            entity: 'inventory_item',
            id: item.id,
            operation: 'UPSERT',
            revision: item.localRevision,
            item,
          });
        }
      }
      for (const movement of pendingMovements) {
        result.push({
          entity: 'inventory_movement',
          id: movement.id,
          operation: 'UPSERT',
          revision: null,
          movement,
        });
      }
      for (const item of pendingItems) {
        if (item.syncStatus === 'PENDING_DELETE') {
          result.push({
            entity: 'inventory_item',
            id: item.id,
            operation: 'DELETE',
            revision: item.localRevision,
            item,
          });
        }
      }
      for (const shoppingItem of pendingShopping) {
        if (shoppingItem.syncStatus === 'PENDING_UPSERT') {
          result.push({
            entity: 'shopping_item',
            id: shoppingItem.id,
            operation: 'UPSERT',
            revision: shoppingItem.localRevision,
            shoppingItem,
          });
        }
      }
      for (const shoppingItem of pendingShopping) {
        if (shoppingItem.syncStatus === 'PENDING_DELETE') {
          result.push({
            entity: 'shopping_item',
            id: shoppingItem.id,
            operation: 'DELETE',
            revision: shoppingItem.localRevision,
            shoppingItem,
          });
        }
      }
      for (const product of pendingProducts) {
        if (product.syncStatus === 'PENDING_DELETE') {
          result.push({
            entity: 'product',
            id: product.id,
            operation: 'DELETE',
            revision: product.localRevision,
            product,
          });
        }
      }
      return result;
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
      const pendingShopping = db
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
      const rejectedShopping = db
        .select({ id: shoppingItems.id })
        .from(shoppingItems)
        .where(
          and(eq(shoppingItems.householdId, householdId), eq(shoppingItems.syncStatus, 'REJECTED')),
        )
        .all().length;
      return rejectedProducts + rejectedItems + rejectedMovements + rejectedShopping;
    },

    getSyncState,
    saveSyncState,

    clearCursor(householdId) {
      db.update(syncState)
        .set({ cursor: null })
        .where(eq(syncState.householdId, householdId))
        .run();
    },

    applyPushResults(householdId, results) {
      db.transaction((tx) => {
        const household = tx
          .select({ id: households.id })
          .from(households)
          .where(eq(households.id, householdId))
          .get();
        if (!household) {
          return;
        }
        for (const result of results) {
          if (result.entity === 'product') {
            applyProductPushResult(tx, householdId, result);
          } else if (result.entity === 'inventory_item') {
            applyItemPushResult(tx, householdId, result);
          } else if (result.entity === 'inventory_movement') {
            applyMovementPushResult(tx, householdId, result);
          } else {
            applyShoppingPushResult(tx, householdId, result);
          }
        }
      });
    },

    applyPull(householdId, params: ApplyPullParams): PullApplySummary {
      return db.transaction((tx) => {
        const household = tx
          .select({ id: households.id })
          .from(households)
          .where(eq(households.id, householdId))
          .get();
        if (!household) {
          return { ghostsRemoved: 0 };
        }

        const returnedProducts = new Set<string>();
        const returnedItems = new Set<string>();
        const returnedMovements = new Set<string>();
        const returnedShopping = new Set<string>();

        for (const change of params.changes) {
          if (change.entity === 'product') {
            returnedProducts.add(change.id);
            const remote = change.product;
            const existingRow = tx.select().from(products).where(eq(products.id, remote.id)).get();
            const existing = existingRow ? productFromRow(existingRow) : null;
            if (existing && existing.householdId !== householdId) {
              continue;
            }
            if (
              existing &&
              (existing.syncStatus === 'PENDING_UPSERT' || existing.syncStatus === 'PENDING_DELETE')
            ) {
              continue;
            }
            const deletedAt =
              change.operation === 'DELETE'
                ? (remote.deletedAt ?? remote.updatedAt)
                : remote.deletedAt;
            const product: Product = {
              id: remote.id,
              householdId,
              catalogFoodId: remote.catalogFoodId,
              name: remote.name,
              barcode: remote.barcode,
              foodGroup: remote.foodGroup,
              defaultUnit: remote.defaultUnit,
              isPriority: remote.isPriority,
              minQuantityMilli: remote.minQuantityMilli,
              createdAt: remote.createdAt,
              updatedAt: remote.updatedAt,
              deletedAt,
              syncStatus: 'SYNCED',
              localRevision: 0,
              rejectedReason: null,
              everSynced: true,
            };
            if (existingRow) {
              tx.update(products)
                .set(productUpdateSet(product))
                .where(eq(products.id, product.id))
                .run();
            } else {
              tx.insert(products).values(productToRow(product)).run();
            }
          } else if (change.entity === 'inventory_item') {
            returnedItems.add(change.id);
            const remote = change.item;
            const existingRow = tx
              .select()
              .from(inventoryItems)
              .where(eq(inventoryItems.id, remote.id))
              .get();
            const existing = existingRow ? itemFromRow(existingRow) : null;
            if (existing && existing.householdId !== householdId) {
              continue;
            }
            if (
              existing &&
              (existing.syncStatus === 'PENDING_UPSERT' || existing.syncStatus === 'PENDING_DELETE')
            ) {
              continue;
            }
            const deletedAt =
              change.operation === 'DELETE'
                ? (remote.deletedAt ?? remote.updatedAt)
                : remote.deletedAt;
            const item: InventoryItem = {
              id: remote.id,
              householdId,
              productId: remote.productId,
              kind: remote.kind,
              quantityMilli: remote.quantityMilli,
              unit: remote.unit,
              location: remote.location,
              state: remote.state,
              purchasedOn: remote.purchasedOn,
              printedExpiry: remote.printedExpiry,
              locationSince: remote.locationSince,
              openedAt: remote.openedAt,
              thawedAt: remote.thawedAt,
              expiresOn: remote.expiresOn,
              expirySource: remote.expirySource,
              recipeRef: remote.recipeRef,
              portions: remote.portions,
              createdAt: remote.createdAt,
              updatedAt: remote.updatedAt,
              deletedAt,
              syncStatus: 'SYNCED',
              localRevision: 0,
              rejectedReason: null,
              everSynced: true,
            };
            if (existingRow) {
              tx.update(inventoryItems)
                .set(itemUpdateSet(item))
                .where(eq(inventoryItems.id, item.id))
                .run();
            } else {
              tx.insert(inventoryItems).values(itemToRow(item)).run();
            }
          } else if (change.entity === 'inventory_movement') {
            returnedMovements.add(change.id);
            const remote = change.movement;
            const existing = tx
              .select({ id: inventoryMovements.id })
              .from(inventoryMovements)
              .where(eq(inventoryMovements.id, remote.id))
              .get();
            if (existing) {
              continue;
            }
            const item = tx
              .select({ id: inventoryItems.id })
              .from(inventoryItems)
              .where(
                and(
                  eq(inventoryItems.householdId, householdId),
                  eq(inventoryItems.id, remote.itemId),
                ),
              )
              .get();
            if (!item) {
              continue;
            }
            const movement: InventoryMovement = {
              id: remote.id,
              householdId,
              itemId: remote.itemId,
              userId: remote.userId,
              type: remote.type,
              quantityDeltaMilli: remote.quantityDeltaMilli,
              fromLocation: remote.fromLocation,
              toLocation: remote.toLocation,
              reason: remote.reason,
              createdAt: remote.createdAt,
              syncStatus: 'SYNCED',
              rejectedReason: null,
            };
            tx.insert(inventoryMovements).values(movementToRow(movement)).run();
          } else {
            returnedShopping.add(change.id);
            const remote = change.shoppingItem;
            const existingRow = tx
              .select()
              .from(shoppingItems)
              .where(eq(shoppingItems.id, remote.id))
              .get();
            const existing = existingRow ? shoppingItemFromRow(existingRow) : null;
            if (existing && existing.householdId !== householdId) {
              continue;
            }
            if (
              existing &&
              (existing.syncStatus === 'PENDING_UPSERT' || existing.syncStatus === 'PENDING_DELETE')
            ) {
              continue;
            }
            const deletedAt =
              change.operation === 'DELETE'
                ? (remote.deletedAt ?? remote.updatedAt)
                : remote.deletedAt;
            const shoppingItem: ShoppingItem = {
              id: remote.id,
              householdId,
              productId: remote.productId,
              name: remote.name,
              quantityMilli: remote.quantityMilli,
              unit: remote.unit,
              source: remote.source,
              status: remote.status,
              addedBy: remote.addedBy,
              boughtBy: remote.boughtBy,
              boughtAt: remote.boughtAt,
              createdAt: remote.createdAt,
              updatedAt: remote.updatedAt,
              deletedAt,
              syncStatus: 'SYNCED',
              localRevision: 0,
              rejectedReason: null,
              everSynced: true,
            };
            if (existingRow) {
              tx.update(shoppingItems)
                .set(shoppingItemUpdateSet(shoppingItem))
                .where(eq(shoppingItems.id, shoppingItem.id))
                .run();
            } else {
              tx.insert(shoppingItems).values(shoppingItemToRow(shoppingItem)).run();
            }
          }
        }

        let ghostsRemoved = 0;
        if (params.fullPull) {
          const ghostProductIds = tx
            .select({ id: products.id })
            .from(products)
            .where(and(eq(products.householdId, householdId), eq(products.syncStatus, 'REJECTED')))
            .all()
            .map((row) => row.id)
            .filter((id) => !returnedProducts.has(id));
          const ghostItemIds = tx
            .select({ id: inventoryItems.id })
            .from(inventoryItems)
            .where(
              and(
                eq(inventoryItems.householdId, householdId),
                eq(inventoryItems.syncStatus, 'REJECTED'),
              ),
            )
            .all()
            .map((row) => row.id)
            .filter((id) => !returnedItems.has(id));
          const ghostMovementIds = tx
            .select({ id: inventoryMovements.id })
            .from(inventoryMovements)
            .where(
              and(
                eq(inventoryMovements.householdId, householdId),
                eq(inventoryMovements.syncStatus, 'REJECTED'),
              ),
            )
            .all()
            .map((row) => row.id)
            .filter((id) => !returnedMovements.has(id));
          const ghostShoppingIds = tx
            .select({ id: shoppingItems.id })
            .from(shoppingItems)
            .where(
              and(
                eq(shoppingItems.householdId, householdId),
                eq(shoppingItems.syncStatus, 'REJECTED'),
              ),
            )
            .all()
            .map((row) => row.id)
            .filter((id) => !returnedShopping.has(id));

          const movementIdsToDelete = new Set<string>(ghostMovementIds);
          if (ghostItemIds.length > 0) {
            const itemMovements = tx
              .select({ id: inventoryMovements.id })
              .from(inventoryMovements)
              .where(
                and(
                  eq(inventoryMovements.householdId, householdId),
                  inArray(inventoryMovements.itemId, ghostItemIds),
                ),
              )
              .all();
            for (const row of itemMovements) {
              movementIdsToDelete.add(row.id);
            }
          }
          if (movementIdsToDelete.size > 0) {
            tx.delete(inventoryMovements)
              .where(
                and(
                  eq(inventoryMovements.householdId, householdId),
                  inArray(inventoryMovements.id, [...movementIdsToDelete]),
                ),
              )
              .run();
            ghostsRemoved += movementIdsToDelete.size;
          }
          if (ghostItemIds.length > 0) {
            tx.delete(inventoryItems)
              .where(
                and(
                  eq(inventoryItems.householdId, householdId),
                  inArray(inventoryItems.id, ghostItemIds),
                ),
              )
              .run();
            ghostsRemoved += ghostItemIds.length;
          }
          if (ghostProductIds.length > 0) {
            tx.delete(products)
              .where(
                and(eq(products.householdId, householdId), inArray(products.id, ghostProductIds)),
              )
              .run();
            ghostsRemoved += ghostProductIds.length;
          }
          if (ghostShoppingIds.length > 0) {
            tx.delete(shoppingItems)
              .where(
                and(
                  eq(shoppingItems.householdId, householdId),
                  inArray(shoppingItems.id, ghostShoppingIds),
                ),
              )
              .run();
            ghostsRemoved += ghostShoppingIds.length;
          }
        }

        tx.insert(syncState)
          .values({
            householdId,
            cursor: params.nextCursor,
            lastSyncedAt: params.lastSyncedAt,
          })
          .onConflictDoUpdate({
            target: syncState.householdId,
            set: { cursor: params.nextCursor, lastSyncedAt: params.lastSyncedAt },
          })
          .run();

        return { ghostsRemoved };
      });
    },
  };
}
