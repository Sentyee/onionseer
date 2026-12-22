import type {
  InventoryContext,
  InventoryItem,
  InventoryMovement,
  InventoryStore,
  Location,
  Product,
} from '@/src/features/inventory/domain/types';
import type {
  PendingSyncChange,
  PullApplySummary,
  SyncRepository,
  SyncState,
} from '@/src/features/inventory/data/sync/syncTypes';

/** Repositorio en memoria para tests de dominio, pantallas y sincronización. */
export class MemoryInventoryStore implements InventoryStore, SyncRepository {
  readonly products = new Map<string, Product>();
  readonly items = new Map<string, InventoryItem>();
  readonly movements = new Map<string, InventoryMovement>();
  readonly syncStates = new Map<string, SyncState>();
  readonly households = new Set<string>();

  addHousehold(householdId: string): void {
    this.households.add(householdId);
  }

  removeHousehold(householdId: string): void {
    this.households.delete(householdId);
    this.syncStates.delete(householdId);
    for (const [id, product] of [...this.products.entries()]) {
      if (product.householdId === householdId) {
        this.products.delete(id);
      }
    }
    for (const [id, item] of [...this.items.entries()]) {
      if (item.householdId === householdId) {
        this.items.delete(id);
      }
    }
    for (const [id, movement] of [...this.movements.entries()]) {
      if (movement.householdId === householdId) {
        this.movements.delete(id);
      }
    }
  }

  clear(): void {
    this.products.clear();
    this.items.clear();
    this.movements.clear();
    this.syncStates.clear();
    this.households.clear();
  }

  isHouseholdPresent(householdId: string): boolean {
    return this.households.has(householdId);
  }

  listProducts(householdId: string): Product[] {
    return [...this.products.values()]
      .filter((product) => product.householdId === householdId && product.deletedAt === null)
      .sort((left, right) => left.name.localeCompare(right.name));
  }

  getProduct(householdId: string, productId: string): Product | null {
    const product = this.products.get(productId);
    return product && product.householdId === householdId ? product : null;
  }

  listItems(householdId: string, location: Location): InventoryItem[] {
    return [...this.items.values()]
      .filter(
        (item) =>
          item.householdId === householdId && item.location === location && item.deletedAt === null,
      )
      .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  }

  getItem(householdId: string, itemId: string): InventoryItem | null {
    const item = this.items.get(itemId);
    return item && item.householdId === householdId ? item : null;
  }

  countActiveItems(householdId: string, productId: string): number {
    return [...this.items.values()].filter(
      (item) =>
        item.householdId === householdId && item.productId === productId && item.deletedAt === null,
    ).length;
  }

  countPendingChanges(householdId: string): number {
    const pendingProducts = [...this.products.values()].filter(
      (product) =>
        product.householdId === householdId &&
        (product.syncStatus === 'PENDING_UPSERT' || product.syncStatus === 'PENDING_DELETE'),
    ).length;
    const pendingItems = [...this.items.values()].filter(
      (item) =>
        item.householdId === householdId &&
        (item.syncStatus === 'PENDING_UPSERT' || item.syncStatus === 'PENDING_DELETE'),
    ).length;
    const pendingMovements = [...this.movements.values()].filter(
      (movement) =>
        movement.householdId === householdId && movement.syncStatus === 'PENDING_UPSERT',
    ).length;
    return pendingProducts + pendingItems + pendingMovements;
  }

  countRejectedChanges(householdId: string): number {
    const rejectedProducts = [...this.products.values()].filter(
      (product) => product.householdId === householdId && product.syncStatus === 'REJECTED',
    ).length;
    const rejectedItems = [...this.items.values()].filter(
      (item) => item.householdId === householdId && item.syncStatus === 'REJECTED',
    ).length;
    const rejectedMovements = [...this.movements.values()].filter(
      (movement) => movement.householdId === householdId && movement.syncStatus === 'REJECTED',
    ).length;
    return rejectedProducts + rejectedItems + rejectedMovements;
  }

  saveProduct(product: Product): void {
    this.products.set(product.id, product);
  }

  saveItem(item: InventoryItem, movement: InventoryMovement | null): void {
    this.items.set(item.id, item);
    if (movement) {
      this.movements.set(movement.id, movement);
    }
  }

  saveProductAndItem(
    product: Product,
    item: InventoryItem,
    movement: InventoryMovement | null,
  ): void {
    this.products.set(product.id, product);
    this.saveItem(item, movement);
  }

  deleteItemHard(householdId: string, itemId: string): void {
    for (const movement of [...this.movements.values()]) {
      if (movement.householdId === householdId && movement.itemId === itemId) {
        this.movements.delete(movement.id);
      }
    }
    const item = this.items.get(itemId);
    if (item && item.householdId === householdId) {
      this.items.delete(itemId);
    }
  }

  deleteProductHard(householdId: string, productId: string): void {
    const product = this.products.get(productId);
    if (product && product.householdId === householdId) {
      this.products.delete(productId);
    }
  }

  listPendingChanges(householdId: string): PendingSyncChange[] {
    const result: PendingSyncChange[] = [];
    for (const product of this.products.values()) {
      if (product.householdId === householdId && product.syncStatus === 'PENDING_UPSERT') {
        result.push({
          entity: 'product',
          id: product.id,
          operation: 'UPSERT',
          revision: product.localRevision,
          product,
        });
      }
    }
    for (const item of this.items.values()) {
      if (item.householdId === householdId && item.syncStatus === 'PENDING_UPSERT') {
        result.push({
          entity: 'inventory_item',
          id: item.id,
          operation: 'UPSERT',
          revision: item.localRevision,
          item,
        });
      }
    }
    for (const movement of this.movements.values()) {
      if (movement.householdId === householdId && movement.syncStatus === 'PENDING_UPSERT') {
        result.push({
          entity: 'inventory_movement',
          id: movement.id,
          operation: 'UPSERT',
          revision: null,
          movement,
        });
      }
    }
    for (const item of this.items.values()) {
      if (item.householdId === householdId && item.syncStatus === 'PENDING_DELETE') {
        result.push({
          entity: 'inventory_item',
          id: item.id,
          operation: 'DELETE',
          revision: item.localRevision,
          item,
        });
      }
    }
    for (const product of this.products.values()) {
      if (product.householdId === householdId && product.syncStatus === 'PENDING_DELETE') {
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
  }

  getSyncState(householdId: string): SyncState {
    const state = this.syncStates.get(householdId);
    return state ? { ...state } : { cursor: null, lastSyncedAt: null };
  }

  saveSyncState(householdId: string, state: SyncState): void {
    if (!this.isHouseholdPresent(householdId)) {
      return;
    }
    this.syncStates.set(householdId, { ...state });
  }

  clearCursor(householdId: string): void {
    const state = this.syncStates.get(householdId);
    if (state) {
      this.syncStates.set(householdId, { ...state, cursor: null });
    }
  }

  applyPushResults(
    householdId: string,
    results: readonly {
      entity: 'product' | 'inventory_item' | 'inventory_movement';
      id: string;
      operation: 'UPSERT' | 'DELETE';
      revision: number | null;
      status: 'APPLIED' | 'REJECTED';
      reason: string | null;
    }[],
  ): void {
    if (!this.isHouseholdPresent(householdId)) {
      return;
    }
    for (const result of results) {
      if (result.entity === 'product') {
        const row = this.products.get(result.id);
        if (!row || row.householdId !== householdId) {
          continue;
        }
        const expected = result.operation === 'UPSERT' ? 'PENDING_UPSERT' : 'PENDING_DELETE';
        if (row.localRevision !== result.revision || row.syncStatus !== expected) {
          continue;
        }
        if (result.status === 'APPLIED') {
          this.products.set(result.id, {
            ...row,
            syncStatus: 'SYNCED',
            localRevision: 0,
            rejectedReason: null,
            everSynced: true,
          });
        } else {
          this.products.set(result.id, {
            ...row,
            syncStatus: 'REJECTED',
            rejectedReason: result.reason ?? 'INVALID_PAYLOAD',
          });
        }
      } else if (result.entity === 'inventory_item') {
        const row = this.items.get(result.id);
        if (!row || row.householdId !== householdId) {
          continue;
        }
        const expected = result.operation === 'UPSERT' ? 'PENDING_UPSERT' : 'PENDING_DELETE';
        if (row.localRevision !== result.revision || row.syncStatus !== expected) {
          continue;
        }
        if (result.status === 'APPLIED') {
          this.items.set(result.id, {
            ...row,
            syncStatus: 'SYNCED',
            localRevision: 0,
            rejectedReason: null,
            everSynced: true,
          });
        } else {
          this.items.set(result.id, {
            ...row,
            syncStatus: 'REJECTED',
            rejectedReason: result.reason ?? 'INVALID_PAYLOAD',
          });
        }
      } else {
        const row = this.movements.get(result.id);
        if (!row || row.householdId !== householdId || row.syncStatus !== 'PENDING_UPSERT') {
          continue;
        }
        if (result.status === 'APPLIED') {
          this.movements.set(result.id, {
            ...row,
            syncStatus: 'SYNCED',
            rejectedReason: null,
          });
        } else {
          this.movements.set(result.id, {
            ...row,
            syncStatus: 'REJECTED',
            rejectedReason: result.reason ?? 'INVALID_PAYLOAD',
          });
        }
      }
    }
  }

  applyPull(
    householdId: string,
    params: Parameters<SyncRepository['applyPull']>[1],
  ): PullApplySummary {
    if (!this.isHouseholdPresent(householdId)) {
      return { ghostsRemoved: 0 };
    }
    const returnedProducts = new Set<string>();
    const returnedItems = new Set<string>();
    const returnedMovements = new Set<string>();

    for (const change of params.changes) {
      if (change.entity === 'product') {
        returnedProducts.add(change.id);
        const remote = change.product;
        const existing = this.products.get(remote.id);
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
          change.operation === 'DELETE' ? (remote.deletedAt ?? remote.updatedAt) : remote.deletedAt;
        const product: Product = {
          id: remote.id,
          householdId,
          catalogFoodId: remote.catalogFoodId,
          name: remote.name,
          barcode: remote.barcode,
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
        this.products.set(product.id, product);
      } else if (change.entity === 'inventory_item') {
        returnedItems.add(change.id);
        const remote = change.item;
        const existing = this.items.get(remote.id);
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
          change.operation === 'DELETE' ? (remote.deletedAt ?? remote.updatedAt) : remote.deletedAt;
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
        this.items.set(item.id, item);
      } else {
        returnedMovements.add(change.id);
        const remote = change.movement;
        if (this.movements.has(remote.id)) {
          continue;
        }
        const item = this.items.get(remote.itemId);
        if (!item || item.householdId !== householdId) {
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
        this.movements.set(movement.id, movement);
      }
    }

    let ghostsRemoved = 0;
    if (params.fullPull) {
      const ghostProductIds = [...this.products.values()]
        .filter(
          (product) =>
            product.householdId === householdId &&
            product.syncStatus === 'REJECTED' &&
            !returnedProducts.has(product.id),
        )
        .map((product) => product.id);
      const ghostItemIds = [...this.items.values()]
        .filter(
          (item) =>
            item.householdId === householdId &&
            item.syncStatus === 'REJECTED' &&
            !returnedItems.has(item.id),
        )
        .map((item) => item.id);
      const ghostItemSet = new Set(ghostItemIds);
      const ghostMovementIds = new Set(
        [...this.movements.values()]
          .filter(
            (movement) =>
              movement.householdId === householdId &&
              !returnedMovements.has(movement.id) &&
              (movement.syncStatus === 'REJECTED' || ghostItemSet.has(movement.itemId)),
          )
          .map((movement) => movement.id),
      );
      for (const id of ghostMovementIds) {
        this.movements.delete(id);
      }
      ghostsRemoved += ghostMovementIds.size;
      for (const id of ghostItemIds) {
        this.items.delete(id);
      }
      ghostsRemoved += ghostItemIds.length;
      for (const id of ghostProductIds) {
        this.products.delete(id);
      }
      ghostsRemoved += ghostProductIds.length;
    }

    this.syncStates.set(householdId, {
      cursor: params.nextCursor,
      lastSyncedAt: params.lastSyncedAt,
    });
    return { ghostsRemoved };
  }
}

/** Contexto determinista: UUID secuenciales y un reloj que avanza 1 s por llamada. */
export function createTestContext(startIso = '2026-06-15T10:00:00.000Z'): InventoryContext {
  let idCounter = 0;
  let timeCounter = 0;
  const startMillis = Date.parse(startIso);
  return {
    newId: () => `00000000-0000-4000-8000-${String(++idCounter).padStart(12, '0')}`,
    now: () => new Date(startMillis + timeCounter++ * 1000).toISOString(),
  };
}
