import { SyncEngine } from '@/src/features/inventory/data/sync/syncEngine';
import type {
  PullChange,
  PullResponse,
  PushChangeRequest,
  PushResult,
  RemoteShoppingItem,
  SyncApi,
} from '@/src/features/inventory/data/sync/syncTypes';
import {
  parsePullResponse,
  toPushChange,
} from '@/src/features/inventory/data/sync/wire';
import type {
  InventoryItem,
  InventoryMovement,
  Product,
} from '@/src/features/inventory/domain/types';
import type { ShoppingItem } from '@/src/features/shopping/domain/types';
import { MemoryInventoryStore } from '../test-utils/memoryInventoryStore';

const HOUSEHOLD = '11111111-1111-4111-8111-111111111111';
const OTHER_HOUSEHOLD = '22222222-2222-4222-8222-222222222222';
const NOW = '2026-06-15T12:00:00.000Z';

function productSeed(overrides: Partial<Product> = {}): Product {
  return {
    id: 'p1',
    householdId: HOUSEHOLD,
    catalogFoodId: null,
    name: 'Leche',
    barcode: null,
    defaultUnit: 'L',
    isPriority: false,
    minQuantityMilli: null,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-01-01T10:00:00.000Z',
    deletedAt: null,
    syncStatus: 'PENDING_UPSERT',
    localRevision: 1,
    rejectedReason: null,
    everSynced: false,
    ...overrides,
  };
}

function itemSeed(overrides: Partial<InventoryItem> = {}): InventoryItem {
  return {
    id: 'i1',
    householdId: HOUSEHOLD,
    productId: 'p1',
    kind: 'INGREDIENT',
    quantityMilli: 1000,
    unit: 'L',
    location: 'FRIDGE',
    state: 'SEALED',
    purchasedOn: null,
    printedExpiry: null,
    locationSince: '2026-01-02T10:00:00.000Z',
    openedAt: null,
    thawedAt: null,
    expiresOn: null,
    expirySource: null,
    recipeRef: null,
    portions: null,
    createdAt: '2026-01-02T10:00:00.000Z',
    updatedAt: '2026-01-02T10:00:00.000Z',
    deletedAt: null,
    syncStatus: 'PENDING_UPSERT',
    localRevision: 1,
    rejectedReason: null,
    everSynced: false,
    ...overrides,
  };
}

function movementSeed(overrides: Partial<InventoryMovement> = {}): InventoryMovement {
  return {
    id: 'm1',
    householdId: HOUSEHOLD,
    itemId: 'i1',
    userId: null,
    type: 'ADD',
    quantityDeltaMilli: 1000,
    fromLocation: null,
    toLocation: 'FRIDGE',
    reason: null,
    createdAt: '2026-01-02T10:00:00.000Z',
    syncStatus: 'PENDING_UPSERT',
    rejectedReason: null,
    ...overrides,
  };
}

function shoppingSeed(overrides: Partial<ShoppingItem> = {}): ShoppingItem {
  return {
    id: 's1',
    householdId: HOUSEHOLD,
    productId: 'p1',
    name: 'Leche',
    quantityMilli: 1000,
    unit: 'L',
    source: 'AUTO_PRIORITY',
    status: 'PENDING',
    addedBy: null,
    boughtBy: null,
    boughtAt: null,
    createdAt: '2026-01-03T10:00:00.000Z',
    updatedAt: '2026-01-03T10:00:00.000Z',
    deletedAt: null,
    syncStatus: 'PENDING_UPSERT',
    localRevision: 1,
    rejectedReason: null,
    everSynced: false,
    ...overrides,
  };
}

function remoteShopping(overrides: Partial<RemoteShoppingItem> = {}): RemoteShoppingItem {
  return {
    id: 's1',
    productId: 'p1',
    name: 'Leche',
    quantityMilli: 1000,
    unit: 'L',
    source: 'AUTO_PRIORITY',
    status: 'PENDING',
    addedBy: 'user-1',
    boughtBy: null,
    boughtAt: null,
    createdAt: '2026-01-03T10:00:00.000Z',
    updatedAt: '2026-01-04T10:00:00.000Z',
    deletedAt: null,
    ...overrides,
  };
}

function shoppingChange(
  remote: RemoteShoppingItem,
  operation: 'UPSERT' | 'DELETE' = 'UPSERT',
): PullChange {
  return { entity: 'shopping_item', id: remote.id, operation, shoppingItem: remote };
}

describe('sync de shopping_item: wire y orden de push', () => {
  it('mapea el push con decimales y null en DELETE', () => {
    const item = shoppingSeed({
      id: 's1',
      productId: 'p1',
      name: 'Leche entera',
      quantityMilli: 1250,
      unit: 'L',
      source: 'MANUAL',
      status: 'PENDING',
    });
    expect(
      toPushChange({
        entity: 'shopping_item',
        id: 's1',
        operation: 'UPSERT',
        revision: 2,
        shoppingItem: item,
      }),
    ).toEqual({
      entity: 'shopping_item',
      id: 's1',
      operation: 'UPSERT',
      payload: {
        productId: 'p1',
        name: 'Leche entera',
        quantity: '1.25',
        unit: 'L',
        source: 'MANUAL',
        status: 'PENDING',
      },
    });
    expect(
      toPushChange({
        entity: 'shopping_item',
        id: 's1',
        operation: 'DELETE',
        revision: 3,
        shoppingItem: item,
      }),
    ).toEqual({ entity: 'shopping_item', id: 's1', operation: 'DELETE', payload: null });
  });

  it('parsea shopping_item en pull y rechaza payloads incoherentes', () => {
    const parsed = parsePullResponse({
      changes: [
        {
          entity: 'shopping_item',
          id: 's1',
          operation: 'UPSERT',
          updatedAt: '2026-01-04T10:00:00.000Z',
          payload: {
            id: 's1',
            productId: 'p1',
            name: 'Leche',
            quantity: '1.5',
            unit: 'L',
            source: 'AUTO_PRIORITY',
            status: 'PENDING',
            addedBy: 'user-1',
            boughtBy: null,
            boughtAt: null,
            createdAt: '2026-01-03T10:00:00.000Z',
            updatedAt: '2026-01-04T10:00:00.000Z',
            deletedAt: null,
          },
        },
      ],
      nextCursor: 'c2',
    });
    expect(parsed.changes[0]).toMatchObject({
      entity: 'shopping_item',
      id: 's1',
      operation: 'UPSERT',
      shoppingItem: {
        productId: 'p1',
        quantityMilli: 1500,
        source: 'AUTO_PRIORITY',
        status: 'PENDING',
        addedBy: 'user-1',
      },
    });
    expect(() =>
      parsePullResponse({
        changes: [
          {
            entity: 'shopping_item',
            id: 's1',
            operation: 'UPSERT',
            payload: {
              id: 's1',
              productId: null,
              name: 'Leche',
              quantity: '1',
              unit: 'L',
              source: 'OTRO',
              status: 'PENDING',
              addedBy: null,
              boughtBy: null,
              boughtAt: null,
              createdAt: '2026-01-03T10:00:00.000Z',
              updatedAt: '2026-01-04T10:00:00.000Z',
              deletedAt: null,
            },
          },
        ],
        nextCursor: null,
      }),
    ).toThrow();
    expect(() =>
      parsePullResponse({
        changes: [
          {
            entity: 'shopping_item',
            id: 's1',
            operation: 'UPSERT',
            payload: {
              id: 's1',
              productId: null,
              name: 'Leche',
              quantity: '0',
              unit: 'L',
              source: 'MANUAL',
              status: 'PENDING',
              addedBy: null,
              boughtBy: null,
              boughtAt: null,
              createdAt: '2026-01-03T10:00:00.000Z',
              updatedAt: '2026-01-04T10:00:00.000Z',
              deletedAt: null,
            },
          },
        ],
        nextCursor: null,
      }),
    ).toThrow();
  });

  it('ordena push: productos, lotes, movimientos, borrados de lote, shopping, borrados de shopping y productos', () => {
    const store = new MemoryInventoryStore();
    store.addHousehold(HOUSEHOLD);
    store.products.set('pUp', productSeed({ id: 'pUp' }));
    store.products.set(
      'pDel',
      productSeed({ id: 'pDel', syncStatus: 'PENDING_DELETE', deletedAt: '2026-01-05T00:00:00Z' }),
    );
    store.items.set('iUp', itemSeed({ id: 'iUp' }));
    store.items.set(
      'iDel',
      itemSeed({ id: 'iDel', syncStatus: 'PENDING_DELETE', deletedAt: '2026-01-05T00:00:00Z' }),
    );
    store.movements.set('m1', movementSeed({ id: 'm1' }));
    store.shoppingItems.set('sUp', shoppingSeed({ id: 'sUp' }));
    store.shoppingItems.set(
      'sDel',
      shoppingSeed({
        id: 'sDel',
        syncStatus: 'PENDING_DELETE',
        deletedAt: '2026-01-05T00:00:00Z',
      }),
    );

    const pending = store.listPendingChanges(HOUSEHOLD);
    expect(
      pending.map((change) => [
        change.entity,
        change.id,
        change.operation,
      ]),
    ).toEqual([
      ['product', 'pUp', 'UPSERT'],
      ['inventory_item', 'iUp', 'UPSERT'],
      ['inventory_movement', 'm1', 'UPSERT'],
      ['inventory_item', 'iDel', 'DELETE'],
      ['shopping_item', 'sUp', 'UPSERT'],
      ['shopping_item', 'sDel', 'DELETE'],
      ['product', 'pDel', 'DELETE'],
    ]);
    expect(store.countPendingChanges(HOUSEHOLD)).toBe(7);
  });

  it('el motor aplica resultados APPLIED/REJECTED de shopping y reconcilia fantasmas', async () => {
    const store = new MemoryInventoryStore();
    store.addHousehold(HOUSEHOLD);
    store.shoppingItems.set('s1', shoppingSeed({ id: 's1' }));
    store.shoppingItems.set('s2', shoppingSeed({ id: 's2' }));

    const push = jest.fn<Promise<PushResult[]>, [string, readonly PushChangeRequest[]]>(
      async (_householdId, changes) =>
        changes.map((change) =>
          change.id === 's1'
            ? { entity: change.entity, id: change.id, status: 'APPLIED', reason: null }
            : {
                entity: change.entity,
                id: change.id,
                status: 'REJECTED',
                reason: 'SHOPPING_ITEM_DUPLICATE',
              },
        ),
    );
    const pull = jest.fn<Promise<PullResponse>, [string, string | null]>(async () => ({
      changes: [],
      nextCursor: 'c1',
    }));
    const engine = new SyncEngine({
      repository: store,
      api: { push, pull } as SyncApi,
      now: () => NOW,
    });

    const result = await engine.sync(HOUSEHOLD);
    expect(result.hadRejection).toBe(true);
    expect(pull).toHaveBeenCalledWith(HOUSEHOLD, null);
    expect(store.getShoppingItem(HOUSEHOLD, 's1')).toMatchObject({
      syncStatus: 'SYNCED',
      localRevision: 0,
      rejectedReason: null,
      everSynced: true,
    });
    expect(store.getShoppingItem(HOUSEHOLD, 's2')).toBeNull();
  });
});

describe('pull de shopping_item', () => {
  it('aplica LWW, respeta pendientes locales, ignora otros hogares y borra fantasmas rechazados', () => {
    const store = new MemoryInventoryStore();
    store.addHousehold(HOUSEHOLD);
    store.addHousehold(OTHER_HOUSEHOLD);
    store.products.set('p1', productSeed({ syncStatus: 'SYNCED', everSynced: true }));
    store.shoppingItems.set(
      'sPending',
      shoppingSeed({
        id: 'sPending',
        name: 'Local',
        syncStatus: 'PENDING_UPSERT',
        localRevision: 4,
      }),
    );
    store.shoppingItems.set(
      'sSynced',
      shoppingSeed({ id: 'sSynced', name: 'Viejo', syncStatus: 'SYNCED', localRevision: 0 }),
    );
    store.shoppingItems.set(
      'sGhost',
      shoppingSeed({
        id: 'sGhost',
        syncStatus: 'REJECTED',
        rejectedReason: 'SHOPPING_ITEM_DUPLICATE',
      }),
    );
    store.shoppingItems.set(
      'sRejectedReturned',
      shoppingSeed({
        id: 'sRejectedReturned',
        syncStatus: 'REJECTED',
        rejectedReason: 'SHOPPING_ITEM_DUPLICATE',
      }),
    );
    store.shoppingItems.set(
      'sOther',
      shoppingSeed({ id: 'sOther', householdId: OTHER_HOUSEHOLD, name: 'Ajeno' }),
    );

    const summary = store.applyPull(HOUSEHOLD, {
      changes: [
        shoppingChange(remoteShopping({ id: 'sPending', name: 'Servidor' })),
        shoppingChange(
          remoteShopping({
            id: 'sSynced',
            name: 'Servidor',
            quantityMilli: 2500,
            source: 'MANUAL',
          }),
        ),
        shoppingChange(
          remoteShopping({
            id: 'sDelete',
            deletedAt: '2026-02-01T00:00:00.000Z',
            updatedAt: '2026-02-01T00:00:00.000Z',
          }),
          'DELETE',
        ),
        shoppingChange(
          remoteShopping({
            id: 'sRejectedReturned',
            name: 'Restaurado',
            status: 'BOUGHT',
            boughtAt: '2026-01-05T00:00:00.000Z',
            boughtBy: 'user-2',
          }),
        ),
        shoppingChange(remoteShopping({ id: 'sOther', name: 'Otro hogar' })),
      ],
      nextCursor: 'c1',
      lastSyncedAt: NOW,
      fullPull: true,
    });

    expect(summary.ghostsRemoved).toBe(1);
    expect(store.getShoppingItem(HOUSEHOLD, 'sPending')).toMatchObject({
      name: 'Local',
      syncStatus: 'PENDING_UPSERT',
      localRevision: 4,
    });
    expect(store.getShoppingItem(HOUSEHOLD, 'sSynced')).toMatchObject({
      name: 'Servidor',
      quantityMilli: 2500,
      source: 'MANUAL',
      syncStatus: 'SYNCED',
      localRevision: 0,
      rejectedReason: null,
      everSynced: true,
    });
    expect(store.getShoppingItem(HOUSEHOLD, 'sDelete')).toMatchObject({
      deletedAt: '2026-02-01T00:00:00.000Z',
      syncStatus: 'SYNCED',
    });
    expect(store.getShoppingItem(HOUSEHOLD, 'sRejectedReturned')).toMatchObject({
      name: 'Restaurado',
      status: 'BOUGHT',
      boughtAt: '2026-01-05T00:00:00.000Z',
      boughtBy: 'user-2',
      syncStatus: 'SYNCED',
      rejectedReason: null,
    });
    expect(store.getShoppingItem(HOUSEHOLD, 'sGhost')).toBeNull();
    expect(store.shoppingItems.get('sOther')).toMatchObject({ name: 'Ajeno' });
  });
});
