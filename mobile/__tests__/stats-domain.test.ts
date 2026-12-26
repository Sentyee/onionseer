import type { FoodGroup } from '@/src/features/catalog/domain/catalog';
import type { MovementType } from '@/src/features/inventory/domain/types';
import {
  MAX_WASTE_STATS_RANGE_DAYS,
  InvalidWasteStatsRangeError,
  localDateInTimeZone,
  resolveWasteStatsMonthRange,
  resolveWasteStatsRange,
} from '@/src/features/stats/domain/calendar';
import { calculateWasteStats, computeWasteStats } from '@/src/features/stats/domain/calculator';
import type {
  StatsLocalSnapshot,
  WasteInventoryData,
  WasteMovementRecord,
  WastePriceObservation,
  WasteProductRecord,
} from '@/src/features/stats/domain/types';

const FROM = '2025-10-01';
const TO = '2025-10-31';
const HOUSEHOLD = '11111111-1111-4111-8111-111111111111';

function id(value: number): string {
  return `00000000-0000-0000-0000-${String(value).padStart(12, '0')}`;
}

const PRODUCT_APPLE = id(1);
const PRODUCT_BREAD = id(2);
const PRODUCT_MYSTERY = id(3);
const PRODUCT_CHEESE = id(4);
const ITEM_APPLE = id(101);
const ITEM_BREAD_G = id(102);
const ITEM_MYSTERY_KG = id(103);
const ITEM_BREAD_KG = id(104);
const ITEM_DISH = id(105);
const FOOD_APPLE = id(201);
const FOOD_UNKNOWN = id(202);

let movementSequence = 9000;

function movement(
  type: MovementType,
  quantityDeltaMilli: number,
  itemId: string | null,
): WasteMovementRecord {
  movementSequence += 1;
  return {
    id: id(movementSequence),
    type,
    quantityDeltaMilli,
    itemId,
    createdAt: '2025-10-10T12:00:00.000Z',
  };
}

function observation(
  productId: string,
  observedOn: string,
  receiptLineId: string,
  normalizedPriceScaled4: bigint,
  baseUnit: WastePriceObservation['baseUnit'],
): WastePriceObservation {
  return {
    productId,
    observedOn,
    receiptLineId,
    normalizedPriceScaled4,
    baseUnit,
  };
}

function emptySnapshot(overrides: Partial<StatsLocalSnapshot> = {}): StatsLocalSnapshot {
  return {
    householdId: HOUSEHOLD,
    timezone: 'UTC',
    receipts: [],
    receiptLines: [],
    stores: [],
    products: [],
    foods: [],
    movements: [],
    items: [],
    ...overrides,
  };
}

describe('estadísticas de desperdicio — dominio puro y paridad con el backend', () => {
  it('agrega cantidades, grupos, movimientos y últimos precios como WasteStatsCalculatorTest', () => {
    const inventory: WasteInventoryData = {
      movements: [
        movement('CONSUME', -2000, ITEM_APPLE),
        movement('DISCARD', -500, ITEM_APPLE),
        movement('CONSUME', -250_000, ITEM_BREAD_G),
        movement('DISCARD', -250, ITEM_BREAD_KG),
        movement('CONSUME', -1000, ITEM_MYSTERY_KG),
        movement('DISCARD', -500, ITEM_MYSTERY_KG),
        movement('DISCARD', -1500, ITEM_DISH),
        movement('MOVE', 1000, ITEM_APPLE),
        movement('CONSUME', -1000, id(999)),
      ],
      items: [
        { id: ITEM_APPLE, productId: PRODUCT_APPLE, unit: 'UNIT' },
        { id: ITEM_BREAD_G, productId: PRODUCT_BREAD, unit: 'G' },
        { id: ITEM_MYSTERY_KG, productId: PRODUCT_MYSTERY, unit: 'KG' },
        { id: ITEM_BREAD_KG, productId: PRODUCT_BREAD, unit: 'KG' },
        { id: ITEM_DISH, productId: null, unit: 'UNIT' },
      ],
      products: [
        { id: PRODUCT_APPLE, name: 'Manzana', catalogFoodId: FOOD_APPLE, foodGroup: 'OTROS' },
        { id: PRODUCT_BREAD, name: 'Pan', catalogFoodId: null, foodGroup: 'CEREAL' },
        { id: PRODUCT_MYSTERY, name: 'Misterio', catalogFoodId: null, foodGroup: null },
        { id: PRODUCT_CHEESE, name: 'Queso', catalogFoodId: null, foodGroup: 'LACTEO' },
      ],
      catalogFoods: [{ id: FOOD_APPLE, foodGroup: 'FRUTA' }],
    };
    const observations = [
      // Empate de fecha: gana el receiptLineId menor (id(21) < id(22)).
      observation(PRODUCT_APPLE, '2025-10-05', id(22), 10_000n, 'UNIT'),
      observation(PRODUCT_APPLE, '2025-10-05', id(21), 9_000n, 'UNIT'),
      observation(PRODUCT_APPLE, '2025-10-04', id(20), 8_000n, 'UNIT'),
      // Gana la fecha mayor; la observación posterior a "to" se ignora.
      observation(PRODUCT_BREAD, '2025-10-10', id(31), 45_000n, 'KG'),
      observation(PRODUCT_BREAD, '2025-10-11', id(32), 50_000n, 'KG'),
      observation(PRODUCT_BREAD, '2025-11-01', id(33), 99_999n, 'KG'),
    ];

    const result = calculateWasteStats(FROM, TO, inventory, observations);

    expect(result.from).toBe(FROM);
    expect(result.to).toBe(TO);
    expect(result.consumedMovements).toBe(3);
    expect(result.discardedMovements).toBe(4);

    expect(result.byUnit).toEqual([
      { unit: 'G', consumedQuantityMilli: 250_000, discardedQuantityMilli: 0 },
      { unit: 'KG', consumedQuantityMilli: 1000, discardedQuantityMilli: 750 },
      { unit: 'UNIT', consumedQuantityMilli: 2000, discardedQuantityMilli: 2000 },
    ]);

    expect(result.estimatedValue).toEqual({
      consumedValueCents: 305,
      discardedValueCents: 170,
      wasteRateScaled4: 3579n,
      unpricedConsumedMovements: 1,
      unpricedDiscardedMovements: 2,
    });

    expect(result.byGroup).toEqual([
      {
        group: 'FRUTA',
        consumedMovements: 1,
        discardedMovements: 1,
        consumedValueCents: 180,
        discardedValueCents: 45,
      },
      {
        group: 'CEREAL',
        consumedMovements: 1,
        discardedMovements: 1,
        consumedValueCents: 125,
        discardedValueCents: 125,
      },
      {
        group: 'PLATO_PREPARADO',
        consumedMovements: 0,
        discardedMovements: 1,
        consumedValueCents: 0,
        discardedValueCents: 0,
      },
      {
        group: 'SIN_CLASIFICAR',
        consumedMovements: 1,
        discardedMovements: 1,
        consumedValueCents: 0,
        discardedValueCents: 0,
      },
    ]);

    expect(result.topDiscarded).toEqual([
      {
        productId: PRODUCT_BREAD,
        name: 'Pan',
        group: 'CEREAL',
        unit: 'KG',
        discardedQuantityMilli: 250,
        estimatedValueCents: 125,
      },
      {
        productId: PRODUCT_APPLE,
        name: 'Manzana',
        group: 'FRUTA',
        unit: 'UNIT',
        discardedQuantityMilli: 500,
        estimatedValueCents: 45,
      },
      {
        productId: null,
        name: null,
        group: 'PLATO_PREPARADO',
        unit: 'UNIT',
        discardedQuantityMilli: 1500,
        estimatedValueCents: null,
      },
      {
        productId: PRODUCT_MYSTERY,
        name: 'Misterio',
        group: 'SIN_CLASIFICAR',
        unit: 'KG',
        discardedQuantityMilli: 500,
        estimatedValueCents: null,
      },
    ]);
  });

  it('redondea cada movimiento HALF_UP, maneja periodo vacío y cae al grupo del producto', () => {
    const product = id(11);
    const item = id(111);
    const inventory: WasteInventoryData = {
      movements: [
        movement('CONSUME', -5, item),
        movement('CONSUME', -5, item),
        movement('DISCARD', -10, item),
      ],
      items: [{ id: item, productId: product, unit: 'UNIT' }],
      products: [{ id: product, name: 'Chicle', catalogFoodId: null, foodGroup: 'OTROS' }],
      catalogFoods: [],
    };
    const observations = [observation(product, '2025-10-01', id(41), 5000n, 'UNIT')];

    const result = calculateWasteStats(FROM, TO, inventory, observations);

    // Cada movimiento se redondea por separado (0,0025 -> 0,00), no al final.
    expect(result.estimatedValue).toEqual({
      consumedValueCents: 0,
      discardedValueCents: 1,
      wasteRateScaled4: 10_000n,
      unpricedConsumedMovements: 0,
      unpricedDiscardedMovements: 0,
    });
    expect(result.byGroup.map((group) => group.group)).toEqual(['OTROS']);

    const empty = calculateWasteStats(
      FROM,
      TO,
      { movements: [], items: [], products: [], catalogFoods: [] },
      [],
    );
    expect(empty).toEqual({
      from: FROM,
      to: TO,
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
    expect(
      calculateWasteStats(
        FROM,
        TO,
        { movements: [], items: [], products: [], catalogFoods: [] },
        undefined,
      ),
    ).toEqual(empty);

    // Catálogo con grupo desconocido cae al grupo del producto; sin grupo válido,
    // SIN_CLASIFICAR.
    const fallbackProduct = id(12);
    const fallbackItem = id(112);
    const fallback: WasteInventoryData = {
      movements: [movement('CONSUME', -1000, fallbackItem)],
      items: [{ id: fallbackItem, productId: fallbackProduct, unit: 'UNIT' }],
      products: [
        {
          id: fallbackProduct,
          name: 'Queso',
          catalogFoodId: FOOD_UNKNOWN,
          foodGroup: 'LACTEO',
        },
      ],
      catalogFoods: [{ id: FOOD_UNKNOWN, foodGroup: 'DESCONOCIDO' as FoodGroup }],
    };
    const fallbackResult = calculateWasteStats(FROM, TO, fallback, []);
    expect(fallbackResult.byGroup[0].group).toBe('LACTEO');
    expect(fallbackResult.estimatedValue.unpricedConsumedMovements).toBe(1);
    expect(fallbackResult.estimatedValue.wasteRateScaled4).toBeNull();
  });

  it('ignora unidades base incompatibles y productos no resueltos', () => {
    const liquidProduct = id(21);
    const unclassifiedProduct = id(22);
    const itemLiters = id(121);
    const itemMissingProduct = id(122);
    const itemUnknownProduct = id(123);
    const inventory: WasteInventoryData = {
      movements: [
        movement('CONSUME', -500, itemLiters),
        movement('DISCARD', -1000, itemMissingProduct),
        movement('DISCARD', -2000, itemUnknownProduct),
      ],
      items: [
        { id: itemLiters, productId: liquidProduct, unit: 'L' },
        { id: itemMissingProduct, productId: id(999), unit: 'UNIT' },
        { id: itemUnknownProduct, productId: unclassifiedProduct, unit: 'UNIT' },
      ],
      products: [
        { id: liquidProduct, name: 'Zumo', catalogFoodId: null, foodGroup: 'LACTEO' },
        { id: unclassifiedProduct, name: 'Raro', catalogFoodId: null, foodGroup: null },
      ],
      catalogFoods: [],
    };
    // La observación es KG: no sirve para un lote en L.
    const observations = [observation(liquidProduct, '2025-10-02', id(51), 30_000n, 'KG')];

    const result = calculateWasteStats(FROM, TO, inventory, observations);

    expect(result.consumedMovements).toBe(1);
    expect(result.discardedMovements).toBe(2);
    expect(result.estimatedValue.unpricedConsumedMovements).toBe(1);
    expect(result.estimatedValue.unpricedDiscardedMovements).toBe(2);
    expect(result.estimatedValue.wasteRateScaled4).toBeNull();
    expect(result.byGroup.map((group) => group.group)).toEqual(['LACTEO', 'SIN_CLASIFICAR']);
    expect(result.topDiscarded.map((row) => row.productId)).toEqual([unclassifiedProduct, null]);
  });

  it('ordena topDiscarded por valor y cantidad con desempates y límite de cinco', () => {
    const zeta = id(31);
    const alfaCereal = id(32);
    const beta = id(33);
    const alfaFruit = id(34);
    const gamma = id(35);

    const products: WasteProductRecord[] = [
      { id: zeta, name: 'Zeta', catalogFoodId: null, foodGroup: 'FRUTA' },
      { id: alfaCereal, name: 'Alfa', catalogFoodId: null, foodGroup: 'CEREAL' },
      { id: beta, name: 'Beta', catalogFoodId: null, foodGroup: 'FRUTA' },
      { id: alfaFruit, name: 'Alfa', catalogFoodId: null, foodGroup: 'FRUTA' },
      { id: gamma, name: 'Gamma', catalogFoodId: null, foodGroup: null },
    ];
    const items = [
      { id: id(301), productId: zeta, unit: 'UNIT' as const },
      { id: id(302), productId: alfaCereal, unit: 'UNIT' as const },
      { id: id(303), productId: beta, unit: 'UNIT' as const },
      { id: id(304), productId: alfaFruit, unit: 'UNIT' as const },
      { id: id(305), productId: gamma, unit: 'UNIT' as const },
      { id: id(306), productId: null, unit: 'UNIT' as const },
    ];
    const inventory: WasteInventoryData = {
      movements: [
        movement('DISCARD', -1000, id(301)),
        movement('DISCARD', -500, id(302)),
        movement('DISCARD', -3000, id(303)),
        movement('DISCARD', -3000, id(304)),
        movement('DISCARD', -4000, id(305)),
        movement('DISCARD', -3500, id(306)),
      ],
      items,
      products,
      catalogFoods: [],
    };
    const observations = [
      observation(zeta, '2025-10-01', id(61), 20_000n, 'UNIT'),
      observation(alfaCereal, '2025-10-01', id(62), 40_000n, 'UNIT'),
    ];

    const result = calculateWasteStats(FROM, TO, inventory, observations);

    // 2 con valor (empate a 2,00: gana el grupo FRUTA) y 3 sin valor por cantidad.
    // Sin valor: Gamma (4), plato preparado (3,5), Alfa de FRUTA (3; gana por nombre a Beta).
    expect(result.topDiscarded.map((row) => row.name)).toEqual([
      'Zeta',
      'Alfa',
      'Gamma',
      null,
      'Alfa',
    ]);
    expect(result.topDiscarded.map((row) => row.group)).toEqual([
      'FRUTA',
      'CEREAL',
      'SIN_CLASIFICAR',
      'PLATO_PREPARADO',
      'FRUTA',
    ]);
    expect(result.topDiscarded[3]).toMatchObject({
      productId: null,
      estimatedValueCents: null,
      discardedQuantityMilli: 3500,
    });
    expect(result.topDiscarded[4]).toMatchObject({
      productId: alfaFruit,
      discardedQuantityMilli: 3000,
    });
  });

  it('resuelve mes y rango por zona horaria del hogar, bisiestos y límites de 366 días', () => {
    const now = '2025-10-31T23:30:00.000Z'; // 1 de noviembre en Kiritimati, 31 de octubre en UTC.
    expect(resolveWasteStatsRange(null, null, now, 'Pacific/Kiritimati')).toEqual({
      from: '2025-11-01',
      to: '2025-11-30',
    });
    expect(resolveWasteStatsRange(undefined, undefined, now, 'UTC')).toEqual({
      from: '2025-10-01',
      to: '2025-10-31',
    });
    expect(resolveWasteStatsRange('  ', null, now, 'UTC')).toEqual({
      from: '2025-10-01',
      to: '2025-10-31',
    });
    expect(resolveWasteStatsMonthRange('2024-02', now, 'UTC')).toEqual({
      from: '2024-02-01',
      to: '2024-02-29',
    });
    expect(resolveWasteStatsMonthRange('2025-02', now, 'UTC')).toEqual({
      from: '2025-02-01',
      to: '2025-02-28',
    });
    expect(resolveWasteStatsRange('2024-01-01', '2024-12-31', now, 'UTC')).toEqual({
      from: '2024-01-01',
      to: '2024-12-31',
    });
    expect(resolveWasteStatsRange('2025-01-01', '2026-01-01', now, 'UTC')).toEqual({
      from: '2025-01-01',
      to: '2026-01-01',
    });
    expect(MAX_WASTE_STATS_RANGE_DAYS).toBe(366);

    for (const [from, to] of [
      ['2025-01-01', null],
      [null, '2025-10-31'],
      ['2025-02-30', '2025-03-01'],
      ['2025-10-02', '2025-10-01'],
      ['2025-01-01', '2026-01-02'],
      ['not-a-date', '2025-10-01'],
    ] as const) {
      expect(() => resolveWasteStatsRange(from, to, now, 'UTC')).toThrow(
        InvalidWasteStatsRangeError,
      );
    }

    expect(localDateInTimeZone('2025-09-30T10:30:00.000Z', 'Pacific/Kiritimati')).toBe(
      '2025-10-01',
    );
    expect(localDateInTimeZone('2025-09-30T09:30:00.000Z', 'Pacific/Kiritimati')).toBe(
      '2025-09-30',
    );
    expect(localDateInTimeZone('2025-10-01T12:00:00.000Z', 'Zona/Inexistente')).toBe('2025-10-01');
  });

  it('filtra movimientos por límites locales en Kiritimati y usa el mes actual por defecto', () => {
    const item = id(401);
    const firstMovement = movement('CONSUME', -1000, item);
    const secondMovement = movement('CONSUME', -1000, item);
    firstMovement.createdAt = '2025-09-30T10:30:00.000Z'; // 1 oct 00:30 local.
    secondMovement.createdAt = '2025-09-30T09:30:00.000Z'; // 30 sep 23:30 local.
    const snapshot = emptySnapshot({
      timezone: 'Pacific/Kiritimati',
      items: [{ id: item, productId: null, unit: 'UNIT' }],
      movements: [firstMovement, secondMovement],
    });

    const octoberFirst = computeWasteStats(snapshot, {
      now: '2025-10-15T00:00:00.000Z',
      from: '2025-10-01',
      to: '2025-10-01',
    });
    expect(octoberFirst.consumedMovements).toBe(1);
    expect(octoberFirst.byUnit).toEqual([
      { unit: 'UNIT', consumedQuantityMilli: 1000, discardedQuantityMilli: 0 },
    ]);

    const septemberThirtieth = computeWasteStats(snapshot, {
      now: '2025-10-15T00:00:00.000Z',
      from: '2025-09-30',
      to: '2025-09-30',
    });
    expect(septemberThirtieth.consumedMovements).toBe(1);

    const bothDays = computeWasteStats(snapshot, {
      now: '2025-10-15T00:00:00.000Z',
      from: '2025-09-30',
      to: '2025-10-01',
    });
    expect(bothDays.consumedMovements).toBe(2);

    const defaultMonth = computeWasteStats(emptySnapshot({ timezone: 'Pacific/Kiritimati' }), {
      now: '2025-10-31T23:30:00.000Z',
    });
    expect(defaultMonth.from).toBe('2025-11-01');
    expect(defaultMonth.to).toBe('2025-11-30');
  });

  it('calcula desde la instantánea local reutilizando observaciones de tickets confirmados', () => {
    const apple = id(501);
    const bread = id(502);
    const foodFruit = id(601);
    const store = id(701);
    const receiptConfirmed = id(801);
    const receiptPending = id(802);
    const lineApple = id(901);
    const lineBread = id(902);
    const linePending = id(903);
    const itemApple = id(1001);
    const itemBread = id(1002);
    const itemDish = id(1003);
    const now = '2025-10-15T10:00:00.000Z';

    const snapshot = emptySnapshot({
      timezone: 'Europe/Madrid',
      stores: [{ id: store, householdId: HOUSEHOLD, name: 'Mercadona' }],
      products: [
        {
          id: apple,
          householdId: HOUSEHOLD,
          catalogFoodId: foodFruit,
          name: 'Manzana',
          foodGroup: 'OTROS',
          deletedAt: null,
        },
        {
          id: bread,
          householdId: HOUSEHOLD,
          catalogFoodId: null,
          name: 'Pan',
          foodGroup: 'CEREAL',
          deletedAt: null,
        },
      ],
      foods: [{ id: foodFruit, foodGroup: 'FRUTA' }],
      receipts: [
        {
          id: receiptConfirmed,
          householdId: HOUSEHOLD,
          storeId: store,
          storeName: 'Mercadona',
          purchasedAt: '2025-10-02',
          localStatus: 'CONFIRMED',
        },
        {
          id: receiptPending,
          householdId: HOUSEHOLD,
          storeId: store,
          storeName: 'Mercadona',
          purchasedAt: '2025-10-02',
          localStatus: 'PENDING_REVIEW',
        },
      ],
      receiptLines: [
        {
          id: lineApple,
          receiptId: receiptConfirmed,
          matchedProductId: apple,
          newProductId: null,
          quantityMilli: 1000,
          unit: 'UNIT',
          unitPriceCents: null,
          totalPriceCents: 100,
        },
        {
          id: lineBread,
          receiptId: receiptConfirmed,
          matchedProductId: bread,
          newProductId: null,
          quantityMilli: 1000,
          unit: 'KG',
          unitPriceCents: 450,
          totalPriceCents: 450,
        },
        {
          id: linePending,
          receiptId: receiptPending,
          matchedProductId: apple,
          newProductId: null,
          quantityMilli: 1000,
          unit: 'UNIT',
          unitPriceCents: null,
          totalPriceCents: 1,
        },
      ],
      items: [
        { id: itemApple, productId: apple, unit: 'UNIT' },
        { id: itemBread, productId: bread, unit: 'KG' },
        { id: itemDish, productId: null, unit: 'UNIT' },
      ],
    });
    const addMovement = (
      type: MovementType,
      quantityDeltaMilli: number,
      itemId: string,
      createdAt: string,
    ) => {
      const record = movement(type, quantityDeltaMilli, itemId);
      record.createdAt = createdAt;
      return record;
    };
    snapshot.movements = [
      addMovement('CONSUME', -2000, itemApple, '2025-10-10T12:00:00.000Z'),
      addMovement('DISCARD', -500, itemApple, '2025-10-10T12:00:00.000Z'),
      addMovement('CONSUME', -500, itemBread, '2025-10-10T12:00:00.000Z'),
      addMovement('DISCARD', -250, itemBread, '2025-10-10T12:00:00.000Z'),
      addMovement('DISCARD', -1500, itemDish, '2025-10-10T12:00:00.000Z'),
      addMovement('ADD', 3000, itemApple, '2025-10-10T12:00:00.000Z'),
      // Noviembre queda fuera del mes de octubre.
      addMovement('CONSUME', -1000, itemApple, '2025-11-02T12:00:00.000Z'),
    ];

    const result = computeWasteStats(snapshot, { now, month: '2025-10' });

    expect(result.from).toBe('2025-10-01');
    expect(result.to).toBe('2025-10-31');
    expect(result.consumedMovements).toBe(2);
    expect(result.discardedMovements).toBe(3);
    expect(result.byUnit).toEqual([
      { unit: 'KG', consumedQuantityMilli: 500, discardedQuantityMilli: 250 },
      { unit: 'UNIT', consumedQuantityMilli: 2000, discardedQuantityMilli: 2000 },
    ]);
    expect(result.estimatedValue).toEqual({
      consumedValueCents: 425,
      discardedValueCents: 163,
      wasteRateScaled4: 2772n,
      unpricedConsumedMovements: 0,
      unpricedDiscardedMovements: 1,
    });
    expect(result.byGroup).toEqual([
      {
        group: 'FRUTA',
        consumedMovements: 1,
        discardedMovements: 1,
        consumedValueCents: 200,
        discardedValueCents: 50,
      },
      {
        group: 'CEREAL',
        consumedMovements: 1,
        discardedMovements: 1,
        consumedValueCents: 225,
        discardedValueCents: 113,
      },
      {
        group: 'PLATO_PREPARADO',
        consumedMovements: 0,
        discardedMovements: 1,
        consumedValueCents: 0,
        discardedValueCents: 0,
      },
    ]);
    expect(result.topDiscarded.map((row) => row.name)).toEqual(['Pan', 'Manzana', null]);
    expect(result.topDiscarded[0]).toMatchObject({
      productId: bread,
      group: 'CEREAL',
      unit: 'KG',
      discardedQuantityMilli: 250,
      estimatedValueCents: 113,
    });
    expect(result.topDiscarded[1]).toMatchObject({
      productId: apple,
      group: 'FRUTA',
      unit: 'UNIT',
      discardedQuantityMilli: 500,
      estimatedValueCents: 50,
    });
    expect(result.topDiscarded[2]).toMatchObject({
      productId: null,
      group: 'PLATO_PREPARADO',
      unit: 'UNIT',
      discardedQuantityMilli: 1500,
      estimatedValueCents: null,
    });
  });
});
