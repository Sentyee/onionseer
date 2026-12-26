import { eq } from 'drizzle-orm';

import {
  foodCatalog,
  households,
  inventoryItems,
  inventoryMovements,
  products,
  receiptLines,
  receiptStores,
  receipts,
} from '@/src/core/database/schema';
import { computeWasteStats } from '@/src/features/stats/domain/calculator';
import { createSqliteStatsLocalRepository } from '@/src/features/stats/data/statsLocalRepository';
import { createTestSqliteDatabase } from '../test-utils/testSqlite';

const HOUSEHOLD = '11111111-1111-4111-8111-111111111111';
const OTHER_HOUSEHOLD = '22222222-2222-4222-8222-222222222222';
const EMPTY_HOUSEHOLD = '33333333-3333-4333-8333-333333333333';
const KIRITIMATI_HOUSEHOLD = '44444444-4444-4444-8444-444444444444';
const NOW = '2025-10-15T10:00:00.000Z';

function uuid(suffix: number): string {
  return `00000000-0000-4000-8000-${String(suffix).padStart(12, '0')}`;
}

const P_APPLE = uuid(1);
const P_BREAD = uuid(2);
const P_MILK = uuid(3);
const P_FOREIGN = uuid(4);
const S_MERCADONA = uuid(11);
const S_LIDL = uuid(12);
const S_OTHER = uuid(13);
const FOOD_FRUTA = uuid(101);
const FOOD_LACTEO = uuid(102);
const R_APPLE = uuid(201);
const R_BREAD = uuid(202);
const R_MILK = uuid(203);
const R_LATE = uuid(204);
const R_PENDING = uuid(205);
const R_REVIEW = uuid(206);
const R_ERROR = uuid(207);
const R_PARSE = uuid(208);
const R_FOREIGN = uuid(209);
const L_APPLE = uuid(301);
const L_BREAD = uuid(302);
const L_MILK = uuid(303);
const L_LATE = uuid(304);
const L_PENDING = uuid(305);
const L_REVIEW = uuid(306);
const L_ERROR = uuid(307);
const L_PARSE = uuid(308);
const L_FOREIGN = uuid(309);
const I_APPLE = uuid(401);
const I_BREAD = uuid(402);
const I_MILK = uuid(403);
const I_DISH = uuid(404);
const I_FOREIGN = uuid(405);
const M_APPLE_CONSUME = uuid(501);
const M_APPLE_DISCARD = uuid(502);
const M_BREAD_CONSUME = uuid(503);
const M_BREAD_DISCARD = uuid(504);
const M_MILK_DISCARD = uuid(505);
const M_DISH_DISCARD = uuid(506);
const M_APPLE_SEPT = uuid(507);
const M_APPLE_ADD = uuid(508);
const M_APPLE_MOVE = uuid(509);
const M_FOREIGN = uuid(510);

type Db = ReturnType<typeof createTestSqliteDatabase>['db'];

function productRow(
  id: string,
  overrides: Partial<typeof products.$inferInsert> = {},
): typeof products.$inferInsert {
  return {
    id,
    householdId: HOUSEHOLD,
    catalogFoodId: null,
    name: 'Producto',
    barcode: null,
    foodGroup: null,
    defaultUnit: 'UNIT',
    isPriority: false,
    minQuantityMilli: null,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    syncStatus: 'SYNCED',
    localRevision: 0,
    rejectedReason: null,
    everSynced: true,
    ...overrides,
  };
}

function itemRow(
  id: string,
  overrides: Partial<typeof inventoryItems.$inferInsert> = {},
): typeof inventoryItems.$inferInsert {
  return {
    id,
    householdId: HOUSEHOLD,
    productId: P_APPLE,
    kind: 'INGREDIENT',
    quantityMilli: 1000,
    unit: 'UNIT',
    location: 'PANTRY',
    state: 'SEALED',
    purchasedOn: null,
    printedExpiry: null,
    locationSince: NOW,
    openedAt: null,
    thawedAt: null,
    expiresOn: null,
    expirySource: null,
    recipeRef: null,
    portions: null,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    syncStatus: 'SYNCED',
    localRevision: 0,
    rejectedReason: null,
    everSynced: true,
    ...overrides,
  };
}

function movementRow(
  id: string,
  overrides: Partial<typeof inventoryMovements.$inferInsert> = {},
): typeof inventoryMovements.$inferInsert {
  return {
    id,
    householdId: HOUSEHOLD,
    itemId: I_APPLE,
    userId: null,
    type: 'CONSUME',
    quantityDeltaMilli: -1000,
    fromLocation: null,
    toLocation: null,
    reason: null,
    createdAt: '2025-10-10T12:00:00.000Z',
    syncStatus: 'SYNCED',
    rejectedReason: null,
    ...overrides,
  };
}

function receiptRow(
  id: string,
  overrides: Partial<typeof receipts.$inferInsert> = {},
): typeof receipts.$inferInsert {
  return {
    id,
    householdId: HOUSEHOLD,
    storeId: S_MERCADONA,
    storeName: 'Mercadona',
    purchasedAt: '2025-10-02',
    totalCents: 500,
    rawOcrText: 'TICKET',
    localStatus: 'CONFIRMED',
    serverStatus: 'CONFIRMED',
    parserKey: 'GENERIC',
    errorReason: null,
    localDirty: false,
    pendingConfirmation: false,
    createdAt: NOW,
    updatedAt: NOW,
    confirmedAt: NOW,
    ...overrides,
  };
}

function lineRow(
  id: string,
  receiptId: string,
  overrides: Partial<typeof receiptLines.$inferInsert> = {},
): typeof receiptLines.$inferInsert {
  return {
    id,
    receiptId,
    lineNo: 1,
    rawText: null,
    parsedName: 'Producto',
    quantityMilli: 1000,
    unit: 'UNIT',
    unitPriceCents: null,
    totalPriceCents: 100,
    matchedProductId: P_APPLE,
    newProductId: null,
    newProductCatalogFoodId: null,
    newProductFoodGroup: null,
    location: 'PANTRY',
    printedExpiry: null,
    expiresOn: null,
    expirySource: null,
    lotId: null,
    movementId: null,
    lotQuantityMilli: null,
    lotUnit: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function seedDatabase(db: Db): void {
  db.insert(households)
    .values([
      {
        id: HOUSEHOLD,
        name: 'Casa',
        currency: 'EUR',
        timezone: 'Europe/Madrid',
        role: 'ADMIN',
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: OTHER_HOUSEHOLD,
        name: 'Otra casa',
        currency: 'EUR',
        timezone: 'UTC',
        role: 'ADMIN',
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: EMPTY_HOUSEHOLD,
        name: 'Vacía',
        currency: 'EUR',
        timezone: 'America/New_York',
        role: 'MEMBER',
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: KIRITIMATI_HOUSEHOLD,
        name: 'Kiritimati',
        currency: 'EUR',
        timezone: 'Pacific/Kiritimati',
        role: 'ADMIN',
        createdAt: NOW,
        updatedAt: NOW,
      },
    ])
    .run();

  db.insert(foodCatalog)
    .values([
      {
        id: FOOD_FRUTA,
        nameEs: 'Manzana',
        nameEn: 'Apple',
        foodGroup: 'FRUTA',
        defaultUnit: 'UNIT',
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: FOOD_LACTEO,
        nameEs: 'Leche',
        nameEn: 'Milk',
        foodGroup: 'LACTEO',
        defaultUnit: 'L',
        createdAt: NOW,
        updatedAt: NOW,
      },
    ])
    .run();

  db.insert(products)
    .values([
      productRow(P_APPLE, {
        catalogFoodId: FOOD_FRUTA,
        name: 'Manzana',
        foodGroup: 'OTROS',
        defaultUnit: 'UNIT',
      }),
      productRow(P_BREAD, {
        name: 'Pan de molde',
        foodGroup: 'CEREAL',
        defaultUnit: 'KG',
      }),
      productRow(P_MILK, {
        name: 'Leche borrada',
        foodGroup: 'LACTEO',
        defaultUnit: 'L',
        deletedAt: '2026-01-01T00:00:00.000Z',
      }),
      productRow(P_FOREIGN, {
        householdId: OTHER_HOUSEHOLD,
        catalogFoodId: FOOD_FRUTA,
        name: 'Ajeno',
        foodGroup: 'FRUTA',
      }),
    ])
    .run();

  db.insert(receiptStores)
    .values([
      {
        id: S_MERCADONA,
        householdId: HOUSEHOLD,
        name: 'Mercadona',
        normalizedName: 'mercadona',
        createdAt: NOW,
      },
      {
        id: S_LIDL,
        householdId: HOUSEHOLD,
        name: 'Lidl',
        normalizedName: 'lidl',
        createdAt: NOW,
      },
      {
        id: S_OTHER,
        householdId: OTHER_HOUSEHOLD,
        name: 'Tienda ajena',
        normalizedName: 'tienda ajena',
        createdAt: NOW,
      },
    ])
    .run();

  db.insert(inventoryItems)
    .values([
      itemRow(I_APPLE, { productId: P_APPLE, kind: 'INGREDIENT', unit: 'UNIT' }),
      itemRow(I_BREAD, {
        productId: P_BREAD,
        kind: 'INGREDIENT',
        unit: 'KG',
        deletedAt: '2026-01-01T00:00:00.000Z',
      }),
      itemRow(I_MILK, {
        productId: P_MILK,
        kind: 'INGREDIENT',
        unit: 'L',
        deletedAt: '2026-01-01T00:00:00.000Z',
      }),
      itemRow(I_DISH, {
        productId: null,
        kind: 'PREPARED_DISH',
        unit: 'UNIT',
      }),
      itemRow(I_FOREIGN, {
        householdId: OTHER_HOUSEHOLD,
        productId: P_FOREIGN,
        kind: 'INGREDIENT',
        unit: 'UNIT',
      }),
    ])
    .run();

  db.insert(receipts)
    .values([
      receiptRow(R_APPLE, {
        storeId: S_MERCADONA,
        storeName: 'Mercadona vieja',
        purchasedAt: '2025-10-02',
      }),
      receiptRow(R_BREAD, {
        storeId: S_LIDL,
        storeName: 'Lidl',
        purchasedAt: '2025-10-03',
        totalCents: 450,
      }),
      receiptRow(R_MILK, {
        storeId: S_MERCADONA,
        storeName: 'Mercadona',
        purchasedAt: '2025-10-02',
        totalCents: 180,
      }),
      receiptRow(R_LATE, {
        storeId: S_MERCADONA,
        storeName: 'Mercadona',
        purchasedAt: '2025-10-20',
        totalCents: 200,
      }),
      receiptRow(R_PENDING, {
        localStatus: 'CONFIRM_PENDING',
        serverStatus: 'PENDING_REVIEW',
        pendingConfirmation: true,
        purchasedAt: '2025-10-04',
        totalCents: 1,
      }),
      receiptRow(R_REVIEW, {
        localStatus: 'PENDING_REVIEW',
        serverStatus: 'PENDING_REVIEW',
        purchasedAt: '2025-10-04',
        totalCents: 1,
      }),
      receiptRow(R_ERROR, {
        localStatus: 'ERROR',
        serverStatus: 'PENDING_REVIEW',
        errorReason: 'validation',
        purchasedAt: '2025-10-04',
        totalCents: 1,
      }),
      receiptRow(R_PARSE, {
        localStatus: 'PENDING_PARSE',
        serverStatus: null,
        purchasedAt: '2025-10-04',
        totalCents: 1,
      }),
      receiptRow(R_FOREIGN, {
        householdId: OTHER_HOUSEHOLD,
        storeId: S_OTHER,
        storeName: 'Tienda ajena',
        purchasedAt: '2025-10-02',
        totalCents: 500,
      }),
    ])
    .run();

  db.insert(receiptLines)
    .values([
      lineRow(L_APPLE, R_APPLE, {
        quantityMilli: 1000,
        unit: 'UNIT',
        totalPriceCents: 100,
        matchedProductId: P_APPLE,
      }),
      lineRow(L_BREAD, R_BREAD, {
        quantityMilli: 1000,
        unit: 'KG',
        unitPriceCents: 450,
        totalPriceCents: 450,
        matchedProductId: P_BREAD,
      }),
      lineRow(L_MILK, R_MILK, {
        quantityMilli: 1000,
        unit: 'L',
        unitPriceCents: 180,
        totalPriceCents: 180,
        matchedProductId: null,
        newProductId: P_MILK,
        newProductFoodGroup: 'LACTEO',
        newProductCatalogFoodId: FOOD_LACTEO,
      }),
      lineRow(L_LATE, R_LATE, {
        quantityMilli: 1000,
        unit: 'UNIT',
        totalPriceCents: 200,
        matchedProductId: P_APPLE,
      }),
      lineRow(L_PENDING, R_PENDING, { totalPriceCents: 1 }),
      lineRow(L_REVIEW, R_REVIEW, { totalPriceCents: 1 }),
      lineRow(L_ERROR, R_ERROR, { totalPriceCents: 1 }),
      lineRow(L_PARSE, R_PARSE, { totalPriceCents: 1 }),
      lineRow(L_FOREIGN, R_FOREIGN, {
        matchedProductId: P_FOREIGN,
        totalPriceCents: 500,
      }),
    ])
    .run();

  db.insert(inventoryMovements)
    .values([
      movementRow(M_APPLE_CONSUME, {
        itemId: I_APPLE,
        type: 'CONSUME',
        quantityDeltaMilli: -2000,
        createdAt: '2025-10-10T12:00:00.000Z',
      }),
      movementRow(M_APPLE_DISCARD, {
        itemId: I_APPLE,
        type: 'DISCARD',
        quantityDeltaMilli: -500,
        createdAt: '2025-10-10T12:00:00.000Z',
      }),
      movementRow(M_BREAD_CONSUME, {
        itemId: I_BREAD,
        type: 'CONSUME',
        quantityDeltaMilli: -500,
        createdAt: '2025-10-10T12:00:00.000Z',
      }),
      movementRow(M_BREAD_DISCARD, {
        itemId: I_BREAD,
        type: 'DISCARD',
        quantityDeltaMilli: -250,
        createdAt: '2025-10-10T12:00:00.000Z',
      }),
      movementRow(M_MILK_DISCARD, {
        itemId: I_MILK,
        type: 'DISCARD',
        quantityDeltaMilli: -500,
        createdAt: '2025-10-10T12:00:00.000Z',
      }),
      movementRow(M_DISH_DISCARD, {
        itemId: I_DISH,
        type: 'DISCARD',
        quantityDeltaMilli: -1500,
        createdAt: '2025-10-10T12:00:00.000Z',
      }),
      movementRow(M_APPLE_SEPT, {
        itemId: I_APPLE,
        type: 'CONSUME',
        quantityDeltaMilli: -1000,
        createdAt: '2025-09-30T21:59:00.000Z', // 30 sep 23:59 en Madrid.
      }),
      movementRow(M_APPLE_ADD, {
        itemId: I_APPLE,
        type: 'ADD',
        quantityDeltaMilli: 3000,
        createdAt: '2025-10-10T12:00:00.000Z',
      }),
      movementRow(M_APPLE_MOVE, {
        itemId: I_APPLE,
        type: 'MOVE',
        quantityDeltaMilli: null,
        createdAt: '2025-10-10T12:00:00.000Z',
      }),
      movementRow(M_FOREIGN, {
        householdId: OTHER_HOUSEHOLD,
        itemId: I_FOREIGN,
        type: 'CONSUME',
        quantityDeltaMilli: -1000,
        createdAt: '2025-10-10T12:00:00.000Z',
      }),
    ])
    .run();
}

describe('repositorio local SQLite de estadísticas de desperdicio', () => {
  it('lee solo el hogar activo, solo CONSUME/DISCARD y conserva lotes/productos borrados', () => {
    const { db } = createTestSqliteDatabase();
    seedDatabase(db);
    const repository = createSqliteStatsLocalRepository(db);

    const snapshot = repository.loadSnapshot(HOUSEHOLD);

    expect(snapshot.householdId).toBe(HOUSEHOLD);
    expect(snapshot.timezone).toBe('Europe/Madrid');
    expect(snapshot.receipts.map((receipt) => receipt.id)).toEqual([
      R_APPLE,
      R_BREAD,
      R_MILK,
      R_LATE,
    ]);
    expect(snapshot.receiptLines.map((line) => line.id)).toEqual([
      L_APPLE,
      L_BREAD,
      L_MILK,
      L_LATE,
    ]);
    expect(snapshot.stores.map((store) => store.id)).toEqual([S_MERCADONA, S_LIDL]);
    expect(snapshot.products.map((product) => product.id)).toEqual([P_APPLE, P_BREAD, P_MILK]);
    expect(snapshot.products.find((product) => product.id === P_MILK)?.deletedAt).not.toBeNull();
    expect(snapshot.foods).toEqual([
      { id: FOOD_FRUTA, foodGroup: 'FRUTA' },
      { id: FOOD_LACTEO, foodGroup: 'LACTEO' },
    ]);
    expect(snapshot.items.map((item) => item.id)).toEqual([I_APPLE, I_BREAD, I_MILK, I_DISH]);
    expect(snapshot.items.find((item) => item.id === I_BREAD)?.productId).toBe(P_BREAD);
    expect(snapshot.movements.map((movement) => movement.id)).toEqual([
      M_APPLE_SEPT,
      M_APPLE_CONSUME,
      M_APPLE_DISCARD,
      M_BREAD_CONSUME,
      M_BREAD_DISCARD,
      M_MILK_DISCARD,
      M_DISH_DISCARD,
    ]);
    expect(
      snapshot.movements.every(
        (movement) => movement.type === 'CONSUME' || movement.type === 'DISCARD',
      ),
    ).toBe(true);

    const stats = computeWasteStats(snapshot, { now: NOW, month: '2025-10' });

    expect(stats.consumedMovements).toBe(2);
    expect(stats.discardedMovements).toBe(4);
    expect(stats.byUnit).toEqual([
      { unit: 'KG', consumedQuantityMilli: 500, discardedQuantityMilli: 250 },
      { unit: 'L', consumedQuantityMilli: 0, discardedQuantityMilli: 500 },
      { unit: 'UNIT', consumedQuantityMilli: 2000, discardedQuantityMilli: 2000 },
    ]);
    expect(stats.estimatedValue).toEqual({
      consumedValueCents: 625,
      discardedValueCents: 303,
      wasteRateScaled4: 3265n,
      unpricedConsumedMovements: 0,
      unpricedDiscardedMovements: 1,
    });
    expect(stats.byGroup).toEqual([
      {
        group: 'FRUTA',
        consumedMovements: 1,
        discardedMovements: 1,
        consumedValueCents: 400,
        discardedValueCents: 100,
      },
      {
        group: 'CEREAL',
        consumedMovements: 1,
        discardedMovements: 1,
        consumedValueCents: 225,
        discardedValueCents: 113,
      },
      {
        group: 'LACTEO',
        consumedMovements: 0,
        discardedMovements: 1,
        consumedValueCents: 0,
        discardedValueCents: 90,
      },
      {
        group: 'PLATO_PREPARADO',
        consumedMovements: 0,
        discardedMovements: 1,
        consumedValueCents: 0,
        discardedValueCents: 0,
      },
    ]);
    expect(stats.topDiscarded.map((row) => row.name)).toEqual([
      'Pan de molde',
      'Manzana',
      'Leche borrada',
      null,
    ]);
    expect(stats.topDiscarded[0]).toMatchObject({
      productId: P_BREAD,
      group: 'CEREAL',
      unit: 'KG',
      discardedQuantityMilli: 250,
      estimatedValueCents: 113,
    });
    expect(stats.topDiscarded[1]).toMatchObject({
      productId: P_APPLE,
      group: 'FRUTA',
      unit: 'UNIT',
      discardedQuantityMilli: 500,
      estimatedValueCents: 100,
    });
    expect(stats.topDiscarded[2]).toMatchObject({
      productId: P_MILK,
      group: 'LACTEO',
      unit: 'L',
      discardedQuantityMilli: 500,
      estimatedValueCents: 90,
    });
    expect(stats.topDiscarded[3]).toMatchObject({
      productId: null,
      name: null,
      group: 'PLATO_PREPARADO',
      unit: 'UNIT',
      discardedQuantityMilli: 1500,
      estimatedValueCents: null,
    });
  });

  it('recalcula al consumir, al borrar lógicamente un producto y al eliminar un ticket confirmado', () => {
    const { db } = createTestSqliteDatabase();
    seedDatabase(db);
    const repository = createSqliteStatsLocalRepository(db);

    db.update(products)
      .set({ deletedAt: '2025-10-15T00:00:00.000Z' })
      .where(eq(products.id, P_APPLE))
      .run();

    db.insert(inventoryMovements)
      .values(
        movementRow(uuid(511), {
          itemId: I_APPLE,
          type: 'CONSUME',
          quantityDeltaMilli: -1000,
          createdAt: '2025-10-12T12:00:00.000Z',
        }),
      )
      .run();

    const afterConsume = repository.loadSnapshot(HOUSEHOLD);
    expect(
      afterConsume.products.find((product) => product.id === P_APPLE)?.deletedAt,
    ).not.toBeNull();
    const statsAfterConsume = computeWasteStats(afterConsume, { now: NOW, month: '2025-10' });
    expect(statsAfterConsume.consumedMovements).toBe(3);
    expect(statsAfterConsume.byUnit).toContainEqual({
      unit: 'UNIT',
      consumedQuantityMilli: 3000,
      discardedQuantityMilli: 2000,
    });
    expect(statsAfterConsume.estimatedValue).toEqual({
      consumedValueCents: 825,
      discardedValueCents: 303,
      wasteRateScaled4: 2686n,
      unpricedConsumedMovements: 0,
      unpricedDiscardedMovements: 1,
    });
    expect(statsAfterConsume.byGroup[0]).toMatchObject({
      group: 'FRUTA',
      consumedMovements: 2,
      discardedMovements: 1,
      consumedValueCents: 600,
      discardedValueCents: 100,
    });
    expect(statsAfterConsume.topDiscarded[1]).toMatchObject({
      productId: P_APPLE,
      name: 'Manzana',
      group: 'FRUTA',
      estimatedValueCents: 100,
    });

    db.delete(receipts).where(eq(receipts.id, R_BREAD)).run();

    const afterDeleteReceipt = repository.loadSnapshot(HOUSEHOLD);
    expect(afterDeleteReceipt.receipts.map((receipt) => receipt.id)).toEqual([
      R_APPLE,
      R_MILK,
      R_LATE,
    ]);
    expect(afterDeleteReceipt.receiptLines.map((line) => line.id)).toEqual([
      L_APPLE,
      L_MILK,
      L_LATE,
    ]);
    const statsAfterDelete = computeWasteStats(afterDeleteReceipt, {
      now: NOW,
      month: '2025-10',
    });
    expect(statsAfterDelete.consumedMovements).toBe(3);
    expect(statsAfterDelete.discardedMovements).toBe(4);
    expect(statsAfterDelete.estimatedValue).toEqual({
      consumedValueCents: 600,
      discardedValueCents: 190,
      wasteRateScaled4: 2405n,
      unpricedConsumedMovements: 1,
      unpricedDiscardedMovements: 2,
    });
    expect(statsAfterDelete.byGroup.find((group) => group.group === 'CEREAL')).toEqual({
      group: 'CEREAL',
      consumedMovements: 1,
      discardedMovements: 1,
      consumedValueCents: 0,
      discardedValueCents: 0,
    });
    expect(statsAfterDelete.topDiscarded.map((row) => row.name)).toEqual([
      'Manzana',
      'Leche borrada',
      null,
      'Pan de molde',
    ]);
    expect(statsAfterDelete.topDiscarded[3]).toMatchObject({
      productId: P_BREAD,
      group: 'CEREAL',
      unit: 'KG',
      discardedQuantityMilli: 250,
      estimatedValueCents: null,
    });
  });

  it('excluye tickets no confirmados y aplica el corte observed_on <= to', () => {
    const { db } = createTestSqliteDatabase();
    seedDatabase(db);
    const repository = createSqliteStatsLocalRepository(db);
    const snapshot = repository.loadSnapshot(HOUSEHOLD);

    const midMonth = computeWasteStats(snapshot, {
      now: NOW,
      from: '2025-10-01',
      to: '2025-10-15',
    });
    expect(midMonth.estimatedValue).toEqual({
      consumedValueCents: 425,
      discardedValueCents: 253,
      wasteRateScaled4: 3732n,
      unpricedConsumedMovements: 0,
      unpricedDiscardedMovements: 1,
    });

    const throughLateReceipt = computeWasteStats(snapshot, {
      now: NOW,
      from: '2025-10-01',
      to: '2025-10-20',
    });
    expect(throughLateReceipt.estimatedValue).toEqual({
      consumedValueCents: 625,
      discardedValueCents: 303,
      wasteRateScaled4: 3265n,
      unpricedConsumedMovements: 0,
      unpricedDiscardedMovements: 1,
    });
    expect(throughLateReceipt.byGroup[0]).toMatchObject({
      group: 'FRUTA',
      consumedValueCents: 400,
      discardedValueCents: 100,
    });
    expect(throughLateReceipt.topDiscarded.map((row) => row.name)).toEqual([
      'Pan de molde',
      'Manzana',
      'Leche borrada',
      null,
    ]);
    expect(throughLateReceipt.topDiscarded[1]).toMatchObject({
      productId: P_APPLE,
      estimatedValueCents: 100,
    });
  });

  it('devuelve estadísticas vacías para un hogar sin datos y respeta la zona Kiritimati', () => {
    const { db } = createTestSqliteDatabase();
    seedDatabase(db);
    const repository = createSqliteStatsLocalRepository(db);

    const emptySnapshot = repository.loadSnapshot(EMPTY_HOUSEHOLD);
    expect(emptySnapshot).toMatchObject({
      householdId: EMPTY_HOUSEHOLD,
      timezone: 'America/New_York',
      receipts: [],
      receiptLines: [],
      stores: [],
      products: [],
      movements: [],
      items: [],
    });
    expect(emptySnapshot.foods).toHaveLength(2);
    expect(computeWasteStats(emptySnapshot, { now: NOW, month: '2025-10' })).toEqual({
      from: '2025-10-01',
      to: '2025-10-31',
      consumedMovements: 0,
      discardedMovements: 0,
      byUnit: [],
      estimatedValue: {
        consumedValueCents: 0,
        discardedValueCents: 0,
        wasteRateScaled4: null,
        unpricedConsumedMovements: 0,
        unpricedDiscardedMovements: 0,
      },
      byGroup: [],
      topDiscarded: [],
    });

    const kiriItem = uuid(701);
    db.insert(inventoryItems)
      .values(
        itemRow(kiriItem, {
          householdId: KIRITIMATI_HOUSEHOLD,
          productId: null,
          kind: 'PREPARED_DISH',
          unit: 'UNIT',
        }),
      )
      .run();
    db.insert(inventoryMovements)
      .values([
        movementRow(uuid(702), {
          householdId: KIRITIMATI_HOUSEHOLD,
          itemId: kiriItem,
          type: 'CONSUME',
          quantityDeltaMilli: -1000,
          createdAt: '2025-09-30T10:30:00.000Z', // 1 oct 00:30 local.
        }),
        movementRow(uuid(703), {
          householdId: KIRITIMATI_HOUSEHOLD,
          itemId: kiriItem,
          type: 'CONSUME',
          quantityDeltaMilli: -1000,
          createdAt: '2025-09-30T09:30:00.000Z', // 30 sep 23:30 local.
        }),
      ])
      .run();
    const kiriSnapshot = repository.loadSnapshot(KIRITIMATI_HOUSEHOLD);
    expect(kiriSnapshot.timezone).toBe('Pacific/Kiritimati');
    expect(
      computeWasteStats(kiriSnapshot, {
        now: NOW,
        from: '2025-10-01',
        to: '2025-10-01',
      }).consumedMovements,
    ).toBe(1);
    expect(
      computeWasteStats(kiriSnapshot, {
        now: NOW,
        from: '2025-09-30',
        to: '2025-09-30',
      }).consumedMovements,
    ).toBe(1);
  });
});
