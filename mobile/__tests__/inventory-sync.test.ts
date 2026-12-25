import type { ApiClient } from '@/src/core/network/apiClient';
import { ApiError } from '@/src/core/network/apiError';
import {
  subscribeLocalDataChanges,
  withLocalChangeNotifier,
} from '@/src/features/inventory/data/localChangeNotifier';
import { createSyncApi } from '@/src/features/inventory/data/sync/syncApi';
import { SyncEngine } from '@/src/features/inventory/data/sync/syncEngine';
import { SyncScheduler } from '@/src/features/inventory/data/sync/syncScheduler';
import {
  deriveSyncIndicatorStatus,
  useSyncRuntimeStore,
} from '@/src/features/inventory/data/sync/syncStateStore';
import type {
  PullChange,
  PullResponse,
  PushChangeRequest,
  PushResult,
  RemoteItem,
  RemoteMovement,
  RemoteProduct,
  SyncApi,
} from '@/src/features/inventory/data/sync/syncTypes';
import {
  decimalToMilli,
  milliToDecimalString,
  parsePullResponse,
  parsePushResponse,
  parseSignedDecimalToMilli,
  toPushChange,
} from '@/src/features/inventory/data/sync/wire';
import type {
  InventoryItem,
  InventoryMovement,
  ItemDetailsInput,
  Product,
} from '@/src/features/inventory/domain/types';
import {
  consumeItem,
  createProduct,
  deleteItem,
  discardItem,
  updateItem,
  updateProduct,
} from '@/src/features/inventory/domain/useCases';
import { MemoryInventoryStore, createTestContext } from '../test-utils/memoryInventoryStore';

const HOUSEHOLD = '11111111-1111-4111-8111-111111111111';
const OTHER_HOUSEHOLD = '22222222-2222-4222-8222-222222222222';
const NOW = '2026-06-15T12:00:00.000Z';

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'p1',
    householdId: HOUSEHOLD,
    catalogFoodId: null,
    name: 'Leche',
    barcode: null,
    foodGroup: null,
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

function makeItem(overrides: Partial<InventoryItem> = {}): InventoryItem {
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

function makeMovement(overrides: Partial<InventoryMovement> = {}): InventoryMovement {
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

function remoteProduct(overrides: Partial<RemoteProduct> = {}): RemoteProduct {
  return {
    id: 'p1',
    catalogFoodId: null,
    name: 'Leche',
    barcode: null,
    foodGroup: null,
    defaultUnit: 'L',
    isPriority: false,
    minQuantityMilli: null,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-01-01T10:00:00.000Z',
    deletedAt: null,
    ...overrides,
  };
}

function remoteItem(overrides: Partial<RemoteItem> = {}): RemoteItem {
  return {
    id: 'i1',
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
    ...overrides,
  };
}

function remoteMovement(overrides: Partial<RemoteMovement> = {}): RemoteMovement {
  return {
    id: 'm1',
    itemId: 'i1',
    userId: null,
    type: 'ADD',
    quantityDeltaMilli: 1000,
    fromLocation: null,
    toLocation: 'FRIDGE',
    reason: null,
    createdAt: '2026-01-02T10:00:00.000Z',
    ...overrides,
  };
}

function productChange(
  product: RemoteProduct,
  operation: 'UPSERT' | 'DELETE' = 'UPSERT',
): PullChange {
  return { entity: 'product', id: product.id, operation, product };
}

function itemChange(item: RemoteItem, operation: 'UPSERT' | 'DELETE' = 'UPSERT'): PullChange {
  return { entity: 'inventory_item', id: item.id, operation, item };
}

function movementChange(movement: RemoteMovement): PullChange {
  return {
    entity: 'inventory_movement',
    id: movement.id,
    operation: 'UPSERT',
    movement,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function waitForCall(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (predicate()) {
      return;
    }
    await Promise.resolve();
  }
  throw new Error('La condición no se cumplió');
}

function setupEngine(api?: Partial<SyncApi>) {
  const store = new MemoryInventoryStore();
  store.addHousehold(HOUSEHOLD);
  store.addHousehold(OTHER_HOUSEHOLD);
  const pull = jest.fn<Promise<PullResponse>, [string, string | null]>(async () => ({
    changes: [],
    nextCursor: 'cursor-1',
  }));
  const push = jest.fn<Promise<PushResult[]>, [string, readonly PushChangeRequest[]]>(
    async (_householdId, changes) =>
      changes.map((change) => ({
        entity: change.entity,
        id: change.id,
        status: 'APPLIED',
        reason: null,
      })),
  );
  if (api?.pull) {
    pull.mockImplementation(api.pull);
  }
  if (api?.push) {
    push.mockImplementation(api.push);
  }
  const engine = new SyncEngine({
    repository: store,
    api: { pull, push },
    now: () => NOW,
  });
  return { store, pull, push, engine };
}

const ITEM_INPUT: ItemDetailsInput = {
  kind: 'INGREDIENT',
  productId: 'p1',
  newProduct: null,
  quantityMilli: 2500,
  unit: 'L',
  state: 'OPENED',
  purchasedOn: null,
  printedExpiry: null,
  expiresOn: null,
  recipeRef: null,
  portions: null,
};

beforeEach(() => {
  useSyncRuntimeStore.getState().reset();
});

describe('conversión decimal y contrato wire de sincronización', () => {
  it('convierte decimales con signo, cero y null sin pasar por coma flotante', () => {
    expect(parseSignedDecimalToMilli('1.5')).toBe(1500);
    expect(parseSignedDecimalToMilli('-0.25')).toBe(-250);
    expect(parseSignedDecimalToMilli('0')).toBe(0);
    expect(parseSignedDecimalToMilli('-0.000')).toBe(0);
    expect(parseSignedDecimalToMilli('000.001')).toBe(1);
    expect(parseSignedDecimalToMilli('999999999.999')).toBe(999_999_999_999);
    expect(() => parseSignedDecimalToMilli('1.2345')).toThrow();
    expect(() => parseSignedDecimalToMilli('abc')).toThrow();
    expect(() => parseSignedDecimalToMilli('1000000000')).toThrow();

    expect(decimalToMilli(null)).toBeNull();
    expect(decimalToMilli(undefined)).toBeNull();
    expect(decimalToMilli(0)).toBe(0);
    expect(decimalToMilli(-1.5)).toBe(-1500);
    expect(decimalToMilli(1.5)).toBe(1500);
    expect(decimalToMilli('2.500')).toBe(2500);
    expect(() => decimalToMilli({})).toThrow();

    expect(milliToDecimalString(1500)).toBe('1.5');
    expect(milliToDecimalString(-250)).toBe('-0.25');
    expect(milliToDecimalString(0)).toBe('0');
    expect(milliToDecimalString(999_999_999_999)).toBe('999999999.999');
  });

  it('mapea el push con strings decimales exactos y DELETE sin payload', () => {
    const product = makeProduct({
      isPriority: true,
      minQuantityMilli: 1500,
      barcode: '123',
      foodGroup: 'LACTEO',
    });
    const productPush = toPushChange({
      entity: 'product',
      id: product.id,
      operation: 'UPSERT',
      revision: 1,
      product,
    });
    expect(productPush).toEqual({
      entity: 'product',
      id: 'p1',
      operation: 'UPSERT',
      payload: {
        catalogFoodId: null,
        name: 'Leche',
        barcode: '123',
        foodGroup: 'LACTEO',
        defaultUnit: 'L',
        isPriority: true,
        minQuantity: '1.5',
      },
    });

    const item = makeItem({
      quantityMilli: 1250,
      expiresOn: '2026-12-31',
      expirySource: 'USER',
      openedAt: '2026-06-02T11:00:00.000Z',
      thawedAt: '2026-06-03T11:00:00.000Z',
    });
    const itemPush = toPushChange({
      entity: 'inventory_item',
      id: item.id,
      operation: 'UPSERT',
      revision: 1,
      item,
    });
    expect(itemPush.payload).toEqual({
      productId: 'p1',
      kind: 'INGREDIENT',
      quantity: '1.25',
      unit: 'L',
      location: 'FRIDGE',
      state: 'SEALED',
      purchasedOn: null,
      printedExpiry: null,
      expiresOn: '2026-12-31',
      expirySource: 'USER',
      openedAt: '2026-06-02T11:00:00.000Z',
      thawedAt: '2026-06-03T11:00:00.000Z',
      recipeRef: null,
      portions: null,
    });

    const adjust = toPushChange({
      entity: 'inventory_movement',
      id: 'm1',
      operation: 'UPSERT',
      revision: null,
      movement: makeMovement({ type: 'ADJUST', quantityDeltaMilli: -250 }),
    });
    expect(adjust.payload).toMatchObject({ quantityDelta: '-0.25' });

    const adjustZero = toPushChange({
      entity: 'inventory_movement',
      id: 'm2',
      operation: 'UPSERT',
      revision: null,
      movement: makeMovement({ id: 'm2', type: 'ADJUST', quantityDeltaMilli: 0 }),
    });
    expect(adjustZero.payload).toMatchObject({ quantityDelta: '0' });

    const move = toPushChange({
      entity: 'inventory_movement',
      id: 'm3',
      operation: 'UPSERT',
      revision: null,
      movement: makeMovement({
        id: 'm3',
        type: 'MOVE',
        quantityDeltaMilli: null,
        fromLocation: 'FRIDGE',
        toLocation: 'FREEZER',
      }),
    });
    expect(move.payload).toMatchObject({ quantityDelta: null });

    const deleted = toPushChange({
      entity: 'product',
      id: 'p1',
      operation: 'DELETE',
      revision: 2,
      product,
    });
    expect(deleted).toEqual({ entity: 'product', id: 'p1', operation: 'DELETE', payload: null });
  });

  it('parsea respuestas de pull y push validando la forma', () => {
    const parsed = parsePullResponse({
      changes: [
        {
          entity: 'product',
          id: 'p1',
          operation: 'UPSERT',
          updatedAt: '2026-01-01T10:00:00Z',
          payload: {
            id: 'p1',
            catalogFoodId: null,
            name: 'Leche',
            barcode: null,
            foodGroup: 'LACTEO',
            defaultUnit: 'L',
            isPriority: true,
            minQuantity: 1.5,
            createdAt: '2026-01-01T10:00:00Z',
            updatedAt: '2026-01-01T10:00:00Z',
            deletedAt: null,
          },
        },
        {
          entity: 'inventory_item',
          id: 'i1',
          operation: 'UPSERT',
          updatedAt: '2026-01-02T10:00:00Z',
          payload: {
            id: 'i1',
            productId: 'p1',
            kind: 'INGREDIENT',
            quantity: '2.5',
            unit: 'L',
            location: 'FRIDGE',
            state: 'SEALED',
            purchasedOn: null,
            printedExpiry: null,
            locationSince: '2026-01-02T10:00:00Z',
            openedAt: '2026-01-03T08:00:00Z',
            thawedAt: null,
            expiresOn: null,
            expirySource: null,
            recipeRef: null,
            portions: null,
            createdAt: '2026-01-02T10:00:00Z',
            updatedAt: '2026-01-02T10:00:00Z',
            deletedAt: null,
          },
        },
        {
          entity: 'inventory_movement',
          id: 'm1',
          operation: 'UPSERT',
          updatedAt: '2026-01-02T10:00:00Z',
          payload: {
            id: 'm1',
            itemId: 'i1',
            userId: null,
            type: 'ADJUST',
            quantityDelta: -0.25,
            fromLocation: null,
            toLocation: null,
            reason: null,
            createdAt: '2026-01-02T10:00:00Z',
          },
        },
      ],
      nextCursor: 'abc',
    });

    expect(parsed.nextCursor).toBe('abc');
    expect(parsed.changes[0]).toMatchObject({
      entity: 'product',
      product: { minQuantityMilli: 1500, foodGroup: 'LACTEO' },
    });
    expect(() =>
      parsePullResponse({
        changes: [
          {
            entity: 'product',
            id: 'p1',
            operation: 'UPSERT',
            payload: {
              id: 'p1',
              catalogFoodId: null,
              name: 'Leche',
              barcode: null,
              foodGroup: 'DULCES',
              defaultUnit: 'L',
              isPriority: false,
              minQuantity: null,
              createdAt: '2026-01-01T10:00:00Z',
              updatedAt: '2026-01-01T10:00:00Z',
              deletedAt: null,
            },
          },
        ],
        nextCursor: null,
      }),
    ).toThrow();
    expect(parsed.changes[1]).toMatchObject({
      entity: 'inventory_item',
      item: { quantityMilli: 2500, openedAt: '2026-01-03T08:00:00Z', thawedAt: null },
    });
    expect(parsed.changes[2]).toMatchObject({
      entity: 'inventory_movement',
      movement: { quantityDeltaMilli: -250 },
    });

    expect(parsePushResponse({ results: [] })).toEqual([]);
    expect(
      parsePushResponse({
        results: [
          { entity: 'product', id: 'p1', status: 'REJECTED', reason: 'NOT_FOUND' },
          { entity: 'inventory_item', id: 'i1', status: 'APPLIED' },
        ],
      }),
    ).toEqual([
      { entity: 'product', id: 'p1', status: 'REJECTED', reason: 'NOT_FOUND' },
      { entity: 'inventory_item', id: 'i1', status: 'APPLIED', reason: null },
    ]);
    expect(() => parsePullResponse({ changes: 'no' })).toThrow();
    expect(() => parsePushResponse({ results: [{ entity: 'product' }] })).toThrow();
  });

  it('el cliente de sync usa las rutas, encoding y statusCodes correctos', async () => {
    const request = jest.fn(async (path: string) => {
      if (path.includes('/push')) {
        return { results: [] };
      }
      return { changes: [], nextCursor: null };
    });
    const api = createSyncApi({ request } as unknown as ApiClient);

    await api.pull('hh', null);
    expect(request).toHaveBeenNthCalledWith(1, '/households/hh/sync/pull', {
      statusCodes: { 400: 'invalid_cursor' },
    });

    await api.pull('hh', 'a b+/?=');
    expect(request).toHaveBeenNthCalledWith(2, '/households/hh/sync/pull?since=a%20b%2B%2F%3F%3D', {
      statusCodes: { 400: 'invalid_cursor' },
    });

    const changes = [
      { entity: 'product' as const, id: 'p1', operation: 'DELETE' as const, payload: null },
    ];
    await api.push('hh', changes);
    expect(request).toHaveBeenNthCalledWith(3, '/households/hh/sync/push', {
      method: 'POST',
      body: { changes },
    });
  });
});

describe('repositorio de sincronización en memoria y aplicación de pull', () => {
  it('aplica pull inicial, borrado lógico, movimientos duplicados/desconocidos y es idempotente', () => {
    const store = new MemoryInventoryStore();
    store.addHousehold(HOUSEHOLD);
    const changes: PullChange[] = [
      productChange(remoteProduct({ minQuantityMilli: 1500, isPriority: true })),
      itemChange(
        remoteItem({
          quantityMilli: 2500,
          openedAt: '2026-01-03T08:00:00.000Z',
          thawedAt: '2026-01-04T08:00:00.000Z',
        }),
      ),
      itemChange(
        remoteItem({
          id: 'i2',
          deletedAt: '2026-02-01T00:00:00.000Z',
          updatedAt: '2026-02-01T00:00:00.000Z',
        }),
        'DELETE',
      ),
      movementChange(remoteMovement({ id: 'm1' })),
      movementChange(remoteMovement({ id: 'm1' })),
      movementChange(remoteMovement({ id: 'm-unknown', itemId: 'missing' })),
    ];

    const summary = store.applyPull(HOUSEHOLD, {
      changes,
      nextCursor: 'cursor-1',
      lastSyncedAt: NOW,
      fullPull: true,
    });

    expect(summary.ghostsRemoved).toBe(0);
    expect(store.products.get('p1')).toMatchObject({
      minQuantityMilli: 1500,
      isPriority: true,
      syncStatus: 'SYNCED',
      localRevision: 0,
      rejectedReason: null,
      everSynced: true,
    });
    expect(store.items.get('i1')).toMatchObject({
      quantityMilli: 2500,
      openedAt: '2026-01-03T08:00:00.000Z',
      thawedAt: '2026-01-04T08:00:00.000Z',
      syncStatus: 'SYNCED',
      localRevision: 0,
      everSynced: true,
    });
    expect(store.items.get('i2')?.deletedAt).toBe('2026-02-01T00:00:00.000Z');
    expect(store.movements.size).toBe(1);
    expect(store.movements.get('m1')).toMatchObject({
      syncStatus: 'SYNCED',
      rejectedReason: null,
    });
    expect(store.getSyncState(HOUSEHOLD)).toEqual({
      cursor: 'cursor-1',
      lastSyncedAt: NOW,
    });

    store.applyPull(HOUSEHOLD, {
      changes,
      nextCursor: 'cursor-2',
      lastSyncedAt: '2026-06-16T12:00:00.000Z',
      fullPull: false,
    });
    expect(store.movements.size).toBe(1);
    expect(store.getSyncState(HOUSEHOLD)).toEqual({
      cursor: 'cursor-2',
      lastSyncedAt: '2026-06-16T12:00:00.000Z',
    });
  });

  it('no pisa filas pendientes y sí sobrescribe rechazadas o sincronizadas', () => {
    const store = new MemoryInventoryStore();
    store.addHousehold(HOUSEHOLD);
    store.products.set(
      'pPending',
      makeProduct({
        id: 'pPending',
        name: 'Local',
        syncStatus: 'PENDING_UPSERT',
        localRevision: 4,
      }),
    );
    store.products.set(
      'pRejected',
      makeProduct({
        id: 'pRejected',
        name: 'Rechazado',
        deletedAt: '2026-02-01T00:00:00.000Z',
        syncStatus: 'REJECTED',
        rejectedReason: 'PRODUCT_HAS_ACTIVE_ITEMS',
        everSynced: true,
      }),
    );

    store.applyPull(HOUSEHOLD, {
      changes: [
        productChange(remoteProduct({ id: 'pPending', name: 'Servidor' })),
        productChange(remoteProduct({ id: 'pRejected', name: 'Restaurado', deletedAt: null })),
      ],
      nextCursor: 'c1',
      lastSyncedAt: NOW,
      fullPull: true,
    });

    expect(store.products.get('pPending')).toMatchObject({
      name: 'Local',
      syncStatus: 'PENDING_UPSERT',
      localRevision: 4,
    });
    expect(store.products.get('pRejected')).toMatchObject({
      name: 'Restaurado',
      deletedAt: null,
      syncStatus: 'SYNCED',
      rejectedReason: null,
      localRevision: 0,
      everSynced: true,
    });
  });
});

describe('motor de sincronización: ciclo push → pull', () => {
  it('envía los pendientes en el orden contractual y marca APPLIED con revisión a 0', async () => {
    const { store, pull, push, engine } = setupEngine();
    store.products.set(
      'pUpsert',
      makeProduct({ id: 'pUpsert', updatedAt: '2026-01-01T00:00:00Z' }),
    );
    store.products.set(
      'pDelete',
      makeProduct({
        id: 'pDelete',
        deletedAt: '2026-03-01T00:00:00Z',
        syncStatus: 'PENDING_DELETE',
        localRevision: 2,
        everSynced: true,
        updatedAt: '2026-01-01T00:00:01Z',
      }),
    );
    store.items.set('iUpsert', makeItem({ id: 'iUpsert', updatedAt: '2026-01-01T00:00:00Z' }));
    store.items.set(
      'iDelete',
      makeItem({
        id: 'iDelete',
        deletedAt: '2026-03-01T00:00:00Z',
        syncStatus: 'PENDING_DELETE',
        localRevision: 3,
        everSynced: true,
        updatedAt: '2026-01-01T00:00:01Z',
      }),
    );
    store.movements.set('m1', makeMovement({ id: 'm1', createdAt: '2026-01-01T00:00:00Z' }));

    const result = await engine.sync(HOUSEHOLD);

    expect(push).toHaveBeenCalledTimes(1);
    const sent = push.mock.calls[0][1];
    expect(sent.map((change) => [change.entity, change.id, change.operation])).toEqual([
      ['product', 'pUpsert', 'UPSERT'],
      ['inventory_item', 'iUpsert', 'UPSERT'],
      ['inventory_movement', 'm1', 'UPSERT'],
      ['inventory_item', 'iDelete', 'DELETE'],
      ['product', 'pDelete', 'DELETE'],
    ]);
    const movementPayload = sent.find((change) => change.entity === 'inventory_movement')?.payload;
    expect(movementPayload).toMatchObject({
      itemId: 'i1',
      type: 'ADD',
      quantityDelta: '1',
    });
    expect(sent.find((change) => change.id === 'pDelete')?.payload).toBeNull();
    expect(sent.find((change) => change.id === 'iDelete')?.payload).toBeNull();

    expect(pull).toHaveBeenCalledWith(HOUSEHOLD, null);
    expect(result).toMatchObject({
      pushedChanges: 5,
      hadRejection: false,
      discarded: false,
    });

    for (const id of ['pUpsert', 'pDelete']) {
      expect(store.products.get(id)).toMatchObject({
        syncStatus: 'SYNCED',
        localRevision: 0,
        rejectedReason: null,
        everSynced: true,
      });
    }
    for (const id of ['iUpsert', 'iDelete']) {
      expect(store.items.get(id)).toMatchObject({
        syncStatus: 'SYNCED',
        localRevision: 0,
        rejectedReason: null,
        everSynced: true,
      });
    }
    expect(store.movements.get('m1')).toMatchObject({
      syncStatus: 'SYNCED',
      rejectedReason: null,
    });
    expect(store.getSyncState(HOUSEHOLD)).toEqual({
      cursor: 'cursor-1',
      lastSyncedAt: NOW,
    });
    expect(useSyncRuntimeStore.getState().households[HOUSEHOLD]).toMatchObject({
      phase: 'idle',
      pendingCount: 0,
      rejectedCount: 0,
      rejectionNotice: false,
      lastSyncedAt: NOW,
    });
  });

  it('consume offline lo último: envía CONSUME antes del DELETE del lote', async () => {
    const { store, push, engine } = setupEngine();
    const context = createTestContext();
    store.products.set(
      'p1',
      makeProduct({ syncStatus: 'SYNCED', localRevision: 0, everSynced: true }),
    );
    store.items.set(
      'i1',
      makeItem({ syncStatus: 'SYNCED', localRevision: 0, everSynced: true, quantityMilli: 1000 }),
    );

    consumeItem(store, context, HOUSEHOLD, 'i1', 1000);
    await engine.sync(HOUSEHOLD);

    const sent = push.mock.calls[0][1];
    expect(sent.map((change) => [change.entity, change.id, change.operation])).toEqual([
      ['inventory_movement', expect.any(String), 'UPSERT'],
      ['inventory_item', 'i1', 'DELETE'],
    ]);
    expect(sent[0].payload).toMatchObject({
      itemId: 'i1',
      type: 'CONSUME',
      quantityDelta: '-1',
      reason: null,
    });
    expect(store.items.get('i1')).toMatchObject({
      quantityMilli: 0,
      syncStatus: 'SYNCED',
      everSynced: true,
    });
  });

  it('descarta offline con motivo: envía el lote reducido y el movimiento DISCARD', async () => {
    const { store, push, engine } = setupEngine();
    const context = createTestContext();
    store.products.set(
      'p1',
      makeProduct({ syncStatus: 'SYNCED', localRevision: 0, everSynced: true }),
    );
    store.items.set(
      'i1',
      makeItem({ syncStatus: 'SYNCED', localRevision: 0, everSynced: true, quantityMilli: 1000 }),
    );

    discardItem(store, context, HOUSEHOLD, 'i1', 250, ' Caducado ');
    await engine.sync(HOUSEHOLD);

    const sent = push.mock.calls[0][1];
    expect(sent.map((change) => [change.entity, change.id, change.operation])).toEqual([
      ['inventory_item', 'i1', 'UPSERT'],
      ['inventory_movement', expect.any(String), 'UPSERT'],
    ]);
    expect(sent[0].payload).toMatchObject({ quantity: '0.75' });
    expect(sent[1].payload).toMatchObject({
      itemId: 'i1',
      type: 'DISCARD',
      quantityDelta: '-0.25',
      reason: 'Caducado',
    });
  });

  it('omite el push si no hay pendientes pero hace pull inicial', async () => {
    const { pull, push, engine } = setupEngine();
    const result = await engine.sync(HOUSEHOLD);
    expect(push).not.toHaveBeenCalled();
    expect(pull).toHaveBeenCalledTimes(1);
    expect(pull).toHaveBeenCalledWith(HOUSEHOLD, null);
    expect(result.pushedChanges).toBe(0);
  });

  it('usa el cursor guardado en pulls incrementales', async () => {
    const { store, pull, engine } = setupEngine();
    store.saveSyncState(HOUSEHOLD, { cursor: 'saved-cursor', lastSyncedAt: 'old' });
    pull.mockResolvedValueOnce({ changes: [], nextCursor: 'saved-cursor' });
    await engine.sync(HOUSEHOLD);
    expect(pull).toHaveBeenCalledWith(HOUSEHOLD, 'saved-cursor');
    expect(store.getSyncState(HOUSEHOLD)).toEqual({
      cursor: 'saved-cursor',
      lastSyncedAt: NOW,
    });
  });

  it('recupera un cursor inválido limpiándolo y reintentando como pull completo una vez', async () => {
    const { store, pull, engine } = setupEngine();
    store.saveSyncState(HOUSEHOLD, { cursor: 'bad-cursor', lastSyncedAt: 'old' });
    pull.mockRejectedValueOnce(new ApiError({ status: 400, code: 'invalid_cursor' }));
    pull.mockImplementationOnce(async (_householdId, since) => {
      expect(since).toBeNull();
      expect(store.getSyncState(HOUSEHOLD).cursor).toBeNull();
      return { changes: [], nextCursor: 'fresh-cursor' };
    });

    await engine.sync(HOUSEHOLD);

    expect(pull.mock.calls).toEqual([
      [HOUSEHOLD, 'bad-cursor'],
      [HOUSEHOLD, null],
    ]);
    expect(store.getSyncState(HOUSEHOLD)).toEqual({
      cursor: 'fresh-cursor',
      lastSyncedAt: NOW,
    });
  });

  it('no marca SYNCED si la fila se edita mientras el push está en vuelo', async () => {
    const store = new MemoryInventoryStore();
    store.addHousehold(HOUSEHOLD);
    store.products.set(
      'p1',
      makeProduct({ syncStatus: 'SYNCED', localRevision: 0, everSynced: true }),
    );
    store.items.set('i1', makeItem({ localRevision: 1, everSynced: false }));
    const pendingPush = deferred<PushResult[]>();
    const pull = jest.fn(async () => ({ changes: [], nextCursor: 'c1' }));
    const push = jest.fn(() => pendingPush.promise);
    const engine = new SyncEngine({
      repository: store,
      api: { pull, push },
      now: () => NOW,
    });
    const context = createTestContext();

    const syncPromise = engine.sync(HOUSEHOLD);
    await waitForCall(() => push.mock.calls.length === 1);

    updateItem(store, context, HOUSEHOLD, 'i1', ITEM_INPUT);
    expect(store.items.get('i1')).toMatchObject({
      syncStatus: 'PENDING_UPSERT',
      localRevision: 2,
    });

    pendingPush.resolve([{ entity: 'inventory_item', id: 'i1', status: 'APPLIED', reason: null }]);
    await syncPromise;

    expect(store.items.get('i1')).toMatchObject({
      syncStatus: 'PENDING_UPSERT',
      localRevision: 2,
      everSynced: false,
    });
  });

  it('un REJECTED con revisión cambiada no pisa la edición posterior y fuerza pull completo', async () => {
    const store = new MemoryInventoryStore();
    store.addHousehold(HOUSEHOLD);
    store.products.set('p1', makeProduct({ localRevision: 1 }));
    const pendingPush = deferred<PushResult[]>();
    const pull = jest.fn(async (_householdId: string, since: string | null) => {
      expect(since).toBeNull();
      return { changes: [], nextCursor: 'c1' };
    });
    const push = jest.fn(() => pendingPush.promise);
    const engine = new SyncEngine({
      repository: store,
      api: { pull, push },
      now: () => NOW,
    });
    const context = createTestContext();

    const syncPromise = engine.sync(HOUSEHOLD);
    await waitForCall(() => push.mock.calls.length === 1);
    updateProduct(store, context, HOUSEHOLD, 'p1', { name: 'Leche nueva', defaultUnit: 'L' });
    expect(store.products.get('p1')?.localRevision).toBe(2);

    pendingPush.resolve([{ entity: 'product', id: 'p1', status: 'REJECTED', reason: 'NOT_FOUND' }]);
    await syncPromise;

    expect(pull).toHaveBeenCalledWith(HOUSEHOLD, null);
    expect(store.products.get('p1')).toMatchObject({
      name: 'Leche nueva',
      syncStatus: 'PENDING_UPSERT',
      localRevision: 2,
      rejectedReason: null,
    });
  });

  it('ante PRODUCT_HAS_ACTIVE_ITEMS fuerza pull completo y restaura el producto del servidor', async () => {
    const { store, pull, push, engine } = setupEngine();
    store.saveSyncState(HOUSEHOLD, { cursor: 'old-cursor', lastSyncedAt: 'old' });
    const product = makeProduct({
      syncStatus: 'SYNCED',
      localRevision: 0,
      everSynced: true,
      deletedAt: null,
    });
    // Simula el borrado del producto ya sincronizado (sin lotes activos de ese producto).
    store.products.set(product.id, product);
    store.products.set(
      'p1',
      makeProduct({
        syncStatus: 'PENDING_DELETE',
        localRevision: 1,
        everSynced: true,
        deletedAt: '2026-06-15T12:00:00.000Z',
      }),
    );
    push.mockResolvedValueOnce([
      {
        entity: 'product',
        id: 'p1',
        status: 'REJECTED',
        reason: 'PRODUCT_HAS_ACTIVE_ITEMS',
      },
    ]);
    pull.mockResolvedValueOnce({
      changes: [productChange(remoteProduct({ id: 'p1', deletedAt: null }))],
      nextCursor: 'fresh-cursor',
    });

    const result = await engine.sync(HOUSEHOLD);

    expect(pull).toHaveBeenCalledWith(HOUSEHOLD, null);
    expect(result).toMatchObject({ hadRejection: true, ghostsRemoved: 0 });
    expect(store.products.get('p1')).toMatchObject({
      deletedAt: null,
      syncStatus: 'SYNCED',
      rejectedReason: null,
      localRevision: 0,
      everSynced: true,
    });
    expect(useSyncRuntimeStore.getState().households[HOUSEHOLD]).toMatchObject({
      pendingCount: 0,
      rejectedCount: 0,
      rejectionNotice: true,
    });
  });

  it('limpia fantasmas REJECTED tras un pull completo y avisa del rechazo', async () => {
    const { store, pull, push, engine } = setupEngine();
    store.products.set('pGhost', makeProduct({ id: 'pGhost', name: 'Fantasma' }));
    store.items.set('iGhost', makeItem({ id: 'iGhost', productId: 'pGhost' }));
    store.movements.set('mGhost', makeMovement({ id: 'mGhost', itemId: 'iGhost' }));
    push.mockResolvedValueOnce([
      { entity: 'product', id: 'pGhost', status: 'REJECTED', reason: 'INVALID_PAYLOAD' },
      { entity: 'inventory_item', id: 'iGhost', status: 'REJECTED', reason: 'NOT_FOUND' },
      { entity: 'inventory_movement', id: 'mGhost', status: 'REJECTED', reason: 'NOT_FOUND' },
    ]);
    pull.mockResolvedValueOnce({ changes: [], nextCursor: 'server-cursor' });

    const result = await engine.sync(HOUSEHOLD);

    expect(pull).toHaveBeenCalledWith(HOUSEHOLD, null);
    expect(result.ghostsRemoved).toBe(3);
    expect(store.products.has('pGhost')).toBe(false);
    expect(store.items.has('iGhost')).toBe(false);
    expect(store.movements.has('mGhost')).toBe(false);
    expect(useSyncRuntimeStore.getState().households[HOUSEHOLD]).toMatchObject({
      pendingCount: 0,
      rejectedCount: 0,
      rejectionNotice: true,
    });

    pull.mockResolvedValueOnce({ changes: [], nextCursor: 'server-cursor' });
    await engine.sync(HOUSEHOLD);
    expect(useSyncRuntimeStore.getState().households[HOUSEHOLD]?.rejectionNotice).toBe(false);
  });

  it('si quedan rechazados de un ciclo fallido, el siguiente ciclo fuerza pull completo', async () => {
    const { store, pull, engine } = setupEngine();
    store.saveSyncState(HOUSEHOLD, { cursor: 'old-cursor', lastSyncedAt: 'old' });
    store.products.set(
      'pRejected',
      makeProduct({
        id: 'pRejected',
        syncStatus: 'REJECTED',
        rejectedReason: 'NOT_FOUND',
        everSynced: false,
      }),
    );
    pull.mockResolvedValueOnce({ changes: [], nextCursor: 'fresh-cursor' });

    const result = await engine.sync(HOUSEHOLD);

    expect(pull).toHaveBeenCalledWith(HOUSEHOLD, null);
    expect(result.ghostsRemoved).toBe(1);
    expect(store.products.has('pRejected')).toBe(false);
  });

  it('una fila sincronizada, editada y luego borrada se envía como DELETE en el push', async () => {
    const store = new MemoryInventoryStore();
    store.addHousehold(HOUSEHOLD);
    store.products.set(
      'p1',
      makeProduct({ syncStatus: 'SYNCED', localRevision: 0, everSynced: true }),
    );
    store.items.set('i1', makeItem({ syncStatus: 'SYNCED', localRevision: 0, everSynced: true }));
    const context = createTestContext();
    updateItem(store, context, HOUSEHOLD, 'i1', ITEM_INPUT);
    expect(store.items.get('i1')).toMatchObject({
      syncStatus: 'PENDING_UPSERT',
      localRevision: 1,
      everSynced: true,
    });
    // Evita que la edición añada un movimiento ADJUST pendiente al push de este test.
    store.movements.clear();
    deleteItem(store, createTestContext(), HOUSEHOLD, 'i1');
    expect(store.items.get('i1')).toMatchObject({
      syncStatus: 'PENDING_DELETE',
      localRevision: 2,
      everSynced: true,
    });

    const push = jest.fn(async (_householdId: string, changes: readonly PushChangeRequest[]) =>
      changes.map((change) => ({
        entity: change.entity,
        id: change.id,
        status: 'APPLIED' as const,
        reason: null,
      })),
    );
    const pull = jest.fn(async () => ({ changes: [], nextCursor: 'c1' }));
    const engine = new SyncEngine({
      repository: store,
      api: { pull, push },
      now: () => NOW,
    });

    await engine.sync(HOUSEHOLD);

    expect(push).toHaveBeenCalledTimes(1);
    expect(push.mock.calls[0][1]).toEqual([
      { entity: 'inventory_item', id: 'i1', operation: 'DELETE', payload: null },
    ]);
  });

  it('un error de red del push no toca estados ni rejectedReason', async () => {
    const { store, push, pull, engine } = setupEngine();
    store.products.set('p1', makeProduct());
    push.mockRejectedValueOnce(new ApiError({ status: null, code: 'network' }));

    await expect(engine.sync(HOUSEHOLD)).rejects.toBeInstanceOf(ApiError);
    expect(pull).not.toHaveBeenCalled();
    expect(store.products.get('p1')).toMatchObject({
      syncStatus: 'PENDING_UPSERT',
      localRevision: 1,
      rejectedReason: null,
    });
    expect(useSyncRuntimeStore.getState().households[HOUSEHOLD]?.phase).toBe('error');
  });

  it('un resultado desalineado del push no marca filas', async () => {
    const { store, push, engine } = setupEngine();
    store.products.set('p1', makeProduct());
    push.mockResolvedValueOnce([
      { entity: 'product', id: 'otro', status: 'APPLIED', reason: null },
    ]);

    await expect(engine.sync(HOUSEHOLD)).rejects.toThrow();
    expect(store.products.get('p1')?.syncStatus).toBe('PENDING_UPSERT');
  });

  it('serializa por hogar y programa una segunda pasada si llega otro disparo durante el sync', async () => {
    const store = new MemoryInventoryStore();
    store.addHousehold(HOUSEHOLD);
    const pendingPulls: ReturnType<typeof deferred<PullResponse>>[] = [];
    const pull = jest.fn((_householdId: string, _since: string | null) => {
      const pending = deferred<PullResponse>();
      pendingPulls.push(pending);
      return pending.promise;
    });
    const push = jest.fn(async () => []);
    const engine = new SyncEngine({
      repository: store,
      api: { pull, push },
      now: () => NOW,
    });

    const first = engine.sync(HOUSEHOLD);
    await waitForCall(() => pendingPulls.length === 1);
    const second = engine.sync(HOUSEHOLD);
    expect(second).toBe(first);

    pendingPulls[0].resolve({ changes: [], nextCursor: 'c1' });
    await waitForCall(() => pendingPulls.length === 2);
    pendingPulls[1].resolve({ changes: [], nextCursor: 'c2' });
    await first;

    expect(pull).toHaveBeenCalledTimes(2);
    expect(store.getSyncState(HOUSEHOLD).cursor).toBe('c2');
  });

  it('permite sincronizar dos hogares a la vez (mutex por hogar)', async () => {
    const store = new MemoryInventoryStore();
    store.addHousehold(HOUSEHOLD);
    store.addHousehold(OTHER_HOUSEHOLD);
    const pending = new Map<string, ReturnType<typeof deferred<PullResponse>>>();
    const pull = jest.fn((householdId: string) => {
      const deferredPull = deferred<PullResponse>();
      pending.set(householdId, deferredPull);
      return deferredPull.promise;
    });
    const push = jest.fn(async () => []);
    const engine = new SyncEngine({
      repository: store,
      api: { pull, push },
      now: () => NOW,
    });

    const first = engine.sync(HOUSEHOLD);
    const second = engine.sync(OTHER_HOUSEHOLD);
    await waitForCall(() => pending.has(HOUSEHOLD) && pending.has(OTHER_HOUSEHOLD));
    pending.get(OTHER_HOUSEHOLD)?.resolve({ changes: [], nextCursor: 'other' });
    await second;
    expect(store.getSyncState(OTHER_HOUSEHOLD).cursor).toBe('other');
    expect(store.getSyncState(HOUSEHOLD).cursor).toBeNull();

    pending.get(HOUSEHOLD)?.resolve({ changes: [], nextCursor: 'home' });
    await first;
    expect(store.getSyncState(HOUSEHOLD).cursor).toBe('home');
  });

  it('descarta la respuesta si el hogar/sesión desaparece durante la petición', async () => {
    const { store, pull, engine } = setupEngine();
    const pendingPull = deferred<PullResponse>();
    pull.mockReturnValueOnce(pendingPull.promise);

    const syncPromise = engine.sync(HOUSEHOLD);
    await waitForCall(() => pull.mock.calls.length === 1);
    store.removeHousehold(HOUSEHOLD);
    useSyncRuntimeStore.getState().reset();

    pendingPull.resolve({
      changes: [productChange(remoteProduct({ id: 'pRemote' }))],
      nextCursor: 'c1',
    });
    const result = await syncPromise;

    expect(result.discarded).toBe(true);
    expect(store.products.has('pRemote')).toBe(false);
    expect(store.getSyncState(HOUSEHOLD)).toEqual({ cursor: null, lastSyncedAt: null });
    expect(useSyncRuntimeStore.getState().households[HOUSEHOLD]).toBeUndefined();
  });
});

describe('notificador local, debounce y estado del indicador', () => {
  it('las escrituras de UI notifican y las del motor de sync no', async () => {
    const store = new MemoryInventoryStore();
    store.addHousehold(HOUSEHOLD);
    const notifier = jest.fn();
    const localListener = jest.fn();
    const unsubscribe = subscribeLocalDataChanges(localListener);
    const wrapped = withLocalChangeNotifier(store, notifier);
    const context = createTestContext();

    const product = createProduct(wrapped, context, HOUSEHOLD, { name: 'Leche', defaultUnit: 'L' });
    expect(notifier).toHaveBeenCalledWith(HOUSEHOLD);
    expect(localListener).toHaveBeenCalledWith(HOUSEHOLD);
    notifier.mockClear();
    localListener.mockClear();

    const { pull, push } = setupEngine();
    pull.mockResolvedValueOnce({ changes: [], nextCursor: 'c1' });
    push.mockResolvedValueOnce([
      { entity: 'product', id: product.id, status: 'APPLIED', reason: null },
    ]);
    const engine = new SyncEngine({
      repository: store,
      api: { pull, push },
      now: () => NOW,
    });
    await engine.sync(HOUSEHOLD);
    expect(notifier).not.toHaveBeenCalled();
    expect(localListener).not.toHaveBeenCalled();

    store.applyPull(HOUSEHOLD, {
      changes: [productChange(remoteProduct({ id: 'pRemote', name: 'Remoto' }))],
      nextCursor: 'c2',
      lastSyncedAt: NOW,
      fullPull: false,
    });
    expect(notifier).not.toHaveBeenCalled();
    expect(localListener).not.toHaveBeenCalled();
    unsubscribe();
  });

  it('aplaza cambios locales con debounce y omite el disparo si no hay red', async () => {
    jest.useFakeTimers();
    try {
      const sync = jest.fn(async () => undefined);
      const isOnline = jest.fn(async () => true);
      const scheduler = new SyncScheduler({ engine: { sync }, debounceMs: 500, isOnline });

      scheduler.notifyLocalChange(HOUSEHOLD);
      await jest.advanceTimersByTimeAsync(300);
      scheduler.notifyLocalChange(HOUSEHOLD);
      await jest.advanceTimersByTimeAsync(300);
      expect(sync).not.toHaveBeenCalled();
      await jest.advanceTimersByTimeAsync(200);
      expect(sync).toHaveBeenCalledTimes(1);
      expect(sync).toHaveBeenCalledWith(HOUSEHOLD);

      isOnline.mockResolvedValue(false);
      scheduler.notifyLocalChange(HOUSEHOLD);
      await jest.advanceTimersByTimeAsync(600);
      expect(sync).toHaveBeenCalledTimes(1);

      await scheduler.triggerNow(HOUSEHOLD);
      expect(sync).toHaveBeenCalledTimes(1);
      scheduler.cancelAll();
    } finally {
      jest.useRealTimers();
    }
  });

  it('triggerNow cancela el debounce pendiente y sincroniza al momento', async () => {
    jest.useFakeTimers();
    try {
      const sync = jest.fn(async () => undefined);
      const scheduler = new SyncScheduler({
        engine: { sync },
        debounceMs: 1000,
        isOnline: async () => true,
      });

      scheduler.notifyLocalChange(HOUSEHOLD);
      await scheduler.triggerNow(HOUSEHOLD);
      expect(sync).toHaveBeenCalledTimes(1);
      await jest.advanceTimersByTimeAsync(1500);
      expect(sync).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('deriva los cinco estados del indicador', () => {
    expect(deriveSyncIndicatorStatus({ phase: 'idle', pendingCount: 0, isOnline: true })).toBe(
      'synced',
    );
    expect(deriveSyncIndicatorStatus({ phase: 'idle', pendingCount: 2, isOnline: true })).toBe(
      'pending',
    );
    expect(deriveSyncIndicatorStatus({ phase: 'syncing', pendingCount: 0, isOnline: true })).toBe(
      'syncing',
    );
    expect(deriveSyncIndicatorStatus({ phase: 'error', pendingCount: 0, isOnline: true })).toBe(
      'error',
    );
    expect(deriveSyncIndicatorStatus({ phase: 'syncing', pendingCount: 2, isOnline: false })).toBe(
      'offline',
    );
  });

  it('cuenta pendientes sin incluir REJECTED y los rechazados por separado', () => {
    const store = new MemoryInventoryStore();
    store.addHousehold(HOUSEHOLD);
    store.products.set('p1', makeProduct({ syncStatus: 'REJECTED', localRevision: 2 }));
    store.items.set('i1', makeItem({ syncStatus: 'PENDING_UPSERT' }));
    store.movements.set('m1', makeMovement({ syncStatus: 'PENDING_UPSERT' }));

    expect(store.countPendingChanges(HOUSEHOLD)).toBe(2);
    expect(store.countRejectedChanges(HOUSEHOLD)).toBe(1);
  });
});
