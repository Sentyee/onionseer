import { eq } from 'drizzle-orm';

import {
  foodCatalog,
  households,
  products,
  receiptLines,
  receiptStores,
  receipts,
} from '@/src/core/database/schema';
import {
  buildPriceObservations,
  computeMonthlySpending,
  computePriceComparison,
  computePriceHistory,
} from '@/src/features/prices/domain/insights';
import { createSqlitePricesLocalRepository } from '@/src/features/prices/data/pricesLocalRepository';
import { createTestSqliteDatabase } from '../test-utils/testSqlite';

const HOUSEHOLD = '11111111-1111-4111-8111-111111111111';
const OTHER_HOUSEHOLD = '22222222-2222-4222-8222-222222222222';
const EMPTY_HOUSEHOLD = '33333333-3333-4333-8333-333333333333';
const NOW = '2025-10-15T10:00:00.000Z';

function uuid(suffix: number): string {
  return `00000000-0000-4000-8000-${String(suffix).padStart(12, '0')}`;
}

const P_ACTIVE = uuid(1);
const P_DELETED = uuid(2);
const P_FOREIGN = uuid(3);
const S_MERCADONA = uuid(11);
const S_LIDL = uuid(12);
const S_OTHER = uuid(13);
const FOOD_FRUTA = uuid(101);
const FOOD_LACTEO = uuid(102);
const R_MERCADONA = uuid(201);
const R_LIDL = uuid(202);
const R_DELETE = uuid(203);
const R_PENDING = uuid(204);
const R_ERROR = uuid(205);
const R_REVIEW = uuid(206);
const R_PARSE = uuid(207);
const R_FOREIGN = uuid(208);
const L_APPLE_500G = uuid(301);
const L_MILK = uuid(302);
const L_APPLE_KG = uuid(303);
const L_DELETE = uuid(304);
const L_PENDING = uuid(305);
const L_ERROR = uuid(306);
const L_REVIEW = uuid(307);
const L_PARSE = uuid(308);
const L_FOREIGN = uuid(309);

function seedDatabase(db: ReturnType<typeof createTestSqliteDatabase>['db']): void {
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
      {
        id: P_ACTIVE,
        householdId: HOUSEHOLD,
        catalogFoodId: FOOD_FRUTA,
        name: 'Manzana',
        barcode: null,
        foodGroup: 'OTROS',
        defaultUnit: 'KG',
        isPriority: false,
        minQuantityMilli: null,
        createdAt: NOW,
        updatedAt: NOW,
        deletedAt: null,
        syncStatus: 'SYNCED',
        localRevision: 0,
        rejectedReason: null,
        everSynced: true,
      },
      {
        id: P_DELETED,
        householdId: HOUSEHOLD,
        catalogFoodId: null,
        name: 'Leche borrada',
        barcode: null,
        foodGroup: 'LACTEO',
        defaultUnit: 'L',
        isPriority: false,
        minQuantityMilli: null,
        createdAt: NOW,
        updatedAt: NOW,
        deletedAt: '2026-01-01T00:00:00.000Z',
        syncStatus: 'SYNCED',
        localRevision: 0,
        rejectedReason: null,
        everSynced: true,
      },
      {
        id: P_FOREIGN,
        householdId: OTHER_HOUSEHOLD,
        catalogFoodId: FOOD_FRUTA,
        name: 'Ajeno',
        barcode: null,
        foodGroup: 'FRUTA',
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
      },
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
        id: S_OTHER,
        householdId: OTHER_HOUSEHOLD,
        name: 'Tienda ajena',
        normalizedName: 'tienda ajena',
        createdAt: NOW,
      },
    ])
    .run();

  const receiptRow = (
    id: string,
    overrides: Partial<typeof receipts.$inferInsert> = {},
  ): typeof receipts.$inferInsert => ({
    id,
    householdId: HOUSEHOLD,
    storeId: S_MERCADONA,
    storeName: 'Mercadona',
    purchasedAt: '2025-10-02',
    totalCents: 999,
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
  });

  db.insert(receipts)
    .values([
      receiptRow(R_MERCADONA, {
        storeId: S_MERCADONA,
        storeName: 'Mercadona vieja',
        purchasedAt: '2025-10-02',
      }),
      receiptRow(R_LIDL, {
        storeId: S_LIDL,
        storeName: 'Lidl',
        purchasedAt: '2025-10-03',
        totalCents: 450,
      }),
      receiptRow(R_DELETE, {
        storeId: S_LIDL,
        storeName: 'Lidl',
        purchasedAt: '2025-10-05',
        totalCents: 600,
      }),
      receiptRow(R_PENDING, {
        localStatus: 'CONFIRM_PENDING',
        serverStatus: 'PENDING_REVIEW',
        pendingConfirmation: true,
        purchasedAt: '2025-10-06',
      }),
      receiptRow(R_ERROR, {
        localStatus: 'ERROR',
        serverStatus: 'PENDING_REVIEW',
        errorReason: 'validation',
        purchasedAt: '2025-10-07',
      }),
      receiptRow(R_REVIEW, {
        localStatus: 'PENDING_REVIEW',
        serverStatus: 'PENDING_REVIEW',
        purchasedAt: '2025-10-08',
      }),
      receiptRow(R_PARSE, {
        localStatus: 'PENDING_PARSE',
        serverStatus: null,
        purchasedAt: null,
        confirmedAt: null,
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

  const lineRow = (
    id: string,
    receiptId: string,
    overrides: Partial<typeof receiptLines.$inferInsert> = {},
  ): typeof receiptLines.$inferInsert => ({
    id,
    receiptId,
    lineNo: 1,
    rawText: null,
    parsedName: 'Producto',
    quantityMilli: 1000,
    unit: 'UNIT',
    unitPriceCents: null,
    totalPriceCents: 100,
    matchedProductId: P_ACTIVE,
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
  });

  db.insert(receiptLines)
    .values([
      lineRow(L_APPLE_500G, R_MERCADONA, {
        lineNo: 1,
        quantityMilli: 500_000,
        unit: 'G',
        unitPriceCents: null,
        totalPriceCents: 250,
        matchedProductId: P_ACTIVE,
      }),
      lineRow(L_MILK, R_MERCADONA, {
        lineNo: 2,
        quantityMilli: 1000,
        unit: 'L',
        unitPriceCents: 180,
        totalPriceCents: 180,
        matchedProductId: null,
        newProductId: P_DELETED,
        newProductFoodGroup: 'LACTEO',
      }),
      lineRow(L_APPLE_KG, R_LIDL, {
        quantityMilli: 1000,
        unit: 'KG',
        unitPriceCents: 450,
        totalPriceCents: 450,
        matchedProductId: P_ACTIVE,
      }),
      lineRow(L_DELETE, R_DELETE, {
        quantityMilli: 1000,
        unit: 'KG',
        unitPriceCents: 600,
        totalPriceCents: 600,
        matchedProductId: P_ACTIVE,
      }),
      lineRow(L_PENDING, R_PENDING, { totalPriceCents: 999 }),
      lineRow(L_ERROR, R_ERROR, { totalPriceCents: 999 }),
      lineRow(L_REVIEW, R_REVIEW, { totalPriceCents: 999 }),
      lineRow(L_PARSE, R_PARSE, { totalPriceCents: 999 }),
      lineRow(L_FOREIGN, R_FOREIGN, {
        matchedProductId: P_FOREIGN,
        totalPriceCents: 500,
      }),
    ])
    .run();
}

describe('repositorio local SQLite de precios', () => {
  it('lee solo tickets confirmados del hogar, incluye productos borrados y recalcula al borrar un ticket', () => {
    const { db } = createTestSqliteDatabase();
    seedDatabase(db);
    const repository = createSqlitePricesLocalRepository(db);

    const initial = repository.loadSnapshot(HOUSEHOLD);
    expect(initial.householdId).toBe(HOUSEHOLD);
    expect(initial.timezone).toBe('Europe/Madrid');
    expect(initial.receipts.map((receipt) => receipt.id)).toEqual([R_MERCADONA, R_LIDL, R_DELETE]);
    expect(initial.receiptLines.map((line) => line.id)).toEqual([
      L_APPLE_500G,
      L_MILK,
      L_APPLE_KG,
      L_DELETE,
    ]);
    expect(initial.stores).toEqual([
      { id: S_MERCADONA, householdId: HOUSEHOLD, name: 'Mercadona' },
    ]);
    expect(initial.products.map((product) => product.id)).toEqual([P_ACTIVE, P_DELETED]);
    expect(initial.products.find((product) => product.id === P_DELETED)?.deletedAt).not.toBeNull();
    expect(initial.foods.map((food) => food.id)).toEqual([FOOD_FRUTA, FOOD_LACTEO]);

    const initialObservations = buildPriceObservations(initial);
    expect(initialObservations).toHaveLength(4);
    expect(initialObservations.find((item) => item.receiptLineId === L_APPLE_500G)).toMatchObject({
      productId: P_ACTIVE,
      storeName: 'Mercadona',
      observedOn: '2025-10-02',
      unitPriceCents: 1,
      normalizedPriceScaled4: 50_000n,
      baseUnit: 'KG',
    });
    expect(initialObservations.find((item) => item.receiptLineId === L_MILK)).toMatchObject({
      productId: P_DELETED,
      storeName: 'Mercadona',
      unitPriceCents: 180,
      normalizedPriceScaled4: 18_000n,
      baseUnit: 'L',
    });
    expect(initialObservations.find((item) => item.receiptLineId === L_APPLE_KG)).toMatchObject({
      storeName: 'Lidl',
      normalizedPriceScaled4: 45_000n,
      baseUnit: 'KG',
    });

    const initialSpending = computeMonthlySpending(initial, { month: '2025-10', now: NOW });
    expect(initialSpending.totalCents).toBe(1480);
    expect(initialSpending.lineCount).toBe(4);
    expect(initialSpending.byStore).toEqual([
      { storeId: S_LIDL, storeName: 'Lidl', totalCents: 1050 },
      { storeId: S_MERCADONA, storeName: 'Mercadona', totalCents: 430 },
    ]);
    expect(initialSpending.byGroup).toEqual([
      { group: 'FRUTA', totalCents: 1300 },
      { group: 'LACTEO', totalCents: 180 },
    ]);

    const initialComparison = computePriceComparison(initial, P_ACTIVE);
    expect(initialComparison?.foodGroup).toBe('FRUTA');
    expect(initialComparison?.groups[0].baseUnit).toBe('KG');
    expect(
      initialComparison?.groups[0].stores.map((store) => ({
        name: store.storeName,
        price: store.latestNormalizedPriceScaled4,
        cheapest: store.cheapest,
      })),
    ).toEqual([
      { name: 'Mercadona', price: 50_000n, cheapest: true },
      { name: 'Lidl', price: 60_000n, cheapest: false },
    ]);

    const deletedProductHistory = computePriceHistory(initial, P_DELETED);
    expect(deletedProductHistory).toMatchObject({
      productName: 'Leche borrada',
      foodGroup: 'LACTEO',
    });
    expect(deletedProductHistory?.observations).toHaveLength(1);
    expect(deletedProductHistory?.observations[0].normalizedPriceScaled4).toBe(18_000n);

    db.delete(receipts).where(eq(receipts.id, R_DELETE)).run();
    expect(
      db.select().from(receiptLines).where(eq(receiptLines.receiptId, R_DELETE)).all(),
    ).toHaveLength(0);

    const afterDelete = repository.loadSnapshot(HOUSEHOLD);
    expect(afterDelete.receipts.map((receipt) => receipt.id)).toEqual([R_MERCADONA, R_LIDL]);
    expect(afterDelete.receiptLines).toHaveLength(3);
    expect(buildPriceObservations(afterDelete)).toHaveLength(3);

    const spendingAfterDelete = computeMonthlySpending(afterDelete, {
      month: '2025-10',
      now: NOW,
    });
    expect(spendingAfterDelete.totalCents).toBe(880);
    expect(spendingAfterDelete.lineCount).toBe(3);
    expect(spendingAfterDelete.byStore).toEqual([
      { storeId: S_LIDL, storeName: 'Lidl', totalCents: 450 },
      { storeId: S_MERCADONA, storeName: 'Mercadona', totalCents: 430 },
    ]);
    expect(spendingAfterDelete.byGroup).toEqual([
      { group: 'FRUTA', totalCents: 700 },
      { group: 'LACTEO', totalCents: 180 },
    ]);

    const comparisonAfterDelete = computePriceComparison(afterDelete, P_ACTIVE);
    expect(comparisonAfterDelete?.groups[0].stores).toEqual([
      {
        storeId: S_LIDL,
        storeName: 'Lidl',
        latestNormalizedPriceScaled4: 45_000n,
        latestUnitPriceCents: 450,
        latestObservedOn: '2025-10-03',
        averageNormalizedPriceScaled4: 45_000n,
        observationCount: 1,
        cheapest: true,
      },
      {
        storeId: S_MERCADONA,
        storeName: 'Mercadona',
        latestNormalizedPriceScaled4: 50_000n,
        latestUnitPriceCents: 1,
        latestObservedOn: '2025-10-02',
        averageNormalizedPriceScaled4: 50_000n,
        observationCount: 1,
        cheapest: false,
      },
    ]);
  });

  it('devuelve una instantánea vacía para un hogar sin tickets ni productos', () => {
    const { db } = createTestSqliteDatabase();
    seedDatabase(db);
    const repository = createSqlitePricesLocalRepository(db);
    const snapshot = repository.loadSnapshot(EMPTY_HOUSEHOLD);

    expect(snapshot).toEqual({
      householdId: EMPTY_HOUSEHOLD,
      timezone: 'America/New_York',
      receipts: [],
      receiptLines: [],
      stores: [],
      products: [],
      foods: [
        { id: FOOD_FRUTA, foodGroup: 'FRUTA' },
        { id: FOOD_LACTEO, foodGroup: 'LACTEO' },
      ],
    });
    expect(buildPriceObservations(snapshot)).toEqual([]);
    expect(computeMonthlySpending(snapshot, { month: '2025-10', now: NOW })).toMatchObject({
      totalCents: 0,
      lineCount: 0,
      byStore: [],
      byGroup: [],
    });
    expect(computePriceHistory(snapshot, P_ACTIVE)).toBeNull();
  });
});
