import { FOOD_GROUPS, type FoodGroup } from '@/src/features/catalog/domain/catalog';
import type { Unit } from '@/src/features/inventory/domain/types';
import {
  InvalidPriceMonthError,
  InvalidPriceRangeError,
  localMonthOfInstant,
  priceMonthBounds,
  resolvePriceMonth,
  resolvePriceRange,
  shiftPriceMonth,
} from '@/src/features/prices/domain/calendar';
import { es } from '@/src/core/i18n/locales/es';
import { en } from '@/src/core/i18n/locales/en';
import {
  formatNormalizedPrice,
  formatPriceCents,
  formatPriceDay,
  formatPriceMonth,
  priceBaseUnitLabel,
  priceComparisonRank,
  priceComparisonRankLabelKey,
  priceGroupLabelKey,
} from '@/src/features/prices/domain/format';
import {
  buildPriceObservations,
  comparePriceIds,
  computeMonthlySpending,
  computePriceComparison,
  computePriceHistory,
  filterPricedProducts,
  listPricedProducts,
  resolvePriceProductInfo,
} from '@/src/features/prices/domain/insights';
import { normalizePriceLine } from '@/src/features/prices/domain/normalization';
import type {
  PriceFoodRecord,
  PriceProductRecord,
  PriceReceiptLineRecord,
  PriceReceiptRecord,
  PriceStoreRecord,
  PricesLocalSnapshot,
} from '@/src/features/prices/domain/types';

const HOUSEHOLD = '11111111-1111-4111-8111-111111111111';
const OTHER_HOUSEHOLD = '22222222-2222-4222-8222-222222222222';
const NOW = '2025-11-15T10:00:00.000Z';

function uuid(suffix: number): string {
  return `00000000-0000-4000-8000-${String(suffix).padStart(12, '0')}`;
}

const PRODUCT_ID = uuid(1);
const OTHER_PRODUCT = uuid(2);
const THIRD_PRODUCT = uuid(3);
const NEW_PRODUCT = uuid(4);
const STORE_1 = uuid(11);
const STORE_2 = uuid(12);
const STORE_3 = uuid(13);
const LINE_1 = uuid(21);
const LINE_2 = uuid(22);
const LINE_3 = uuid(23);
const LINE_4 = uuid(24);
const LINE_5 = uuid(25);
const LINE_6 = uuid(26);
const LINE_7 = uuid(27);

function product(
  id: string,
  name: string,
  foodGroup: FoodGroup | null,
  catalogFoodId: string | null = null,
  overrides: Partial<PriceProductRecord> = {},
): PriceProductRecord {
  return {
    id,
    householdId: HOUSEHOLD,
    catalogFoodId,
    name,
    foodGroup,
    deletedAt: null,
    ...overrides,
  };
}

function receipt(id: string, overrides: Partial<PriceReceiptRecord> = {}): PriceReceiptRecord {
  return {
    id,
    householdId: HOUSEHOLD,
    storeId: STORE_1,
    storeName: 'Mercadona',
    purchasedAt: '2025-10-01',
    localStatus: 'CONFIRMED',
    ...overrides,
  };
}

function line(
  id: string,
  receiptId: string,
  overrides: Partial<PriceReceiptLineRecord> = {},
): PriceReceiptLineRecord {
  return {
    id,
    receiptId,
    matchedProductId: PRODUCT_ID,
    newProductId: null,
    quantityMilli: 1000,
    unit: 'UNIT',
    unitPriceCents: null,
    totalPriceCents: 100,
    ...overrides,
  };
}

interface ObservationSpec {
  lineId: string;
  productId?: string;
  storeId: string;
  storeName?: string;
  observedOn: string;
  unit: Unit;
  quantityMilli: number;
  totalPriceCents: number;
  unitPriceCents?: number | null;
}

function snapshotFromSpecs(
  specs: readonly ObservationSpec[],
  options: { products?: PriceProductRecord[]; foods?: PriceFoodRecord[] } = {},
): PricesLocalSnapshot {
  const receipts: PriceReceiptRecord[] = [];
  const receiptLines: PriceReceiptLineRecord[] = [];
  const storeNames = new Map<string, string>();
  specs.forEach((spec, index) => {
    const receiptId = uuid(1000 + index);
    const storeName = spec.storeName ?? `Tienda ${spec.storeId}`;
    if (!storeNames.has(spec.storeId)) {
      storeNames.set(spec.storeId, storeName);
    }
    receipts.push(
      receipt(receiptId, {
        storeId: spec.storeId,
        storeName,
        purchasedAt: spec.observedOn,
      }),
    );
    receiptLines.push(
      line(spec.lineId, receiptId, {
        matchedProductId: spec.productId ?? PRODUCT_ID,
        newProductId: null,
        quantityMilli: spec.quantityMilli,
        unit: spec.unit,
        unitPriceCents: spec.unitPriceCents ?? null,
        totalPriceCents: spec.totalPriceCents,
      }),
    );
  });
  const stores: PriceStoreRecord[] = [...storeNames.entries()].map(([id, name]) => ({
    id,
    householdId: HOUSEHOLD,
    name,
  }));
  return {
    householdId: HOUSEHOLD,
    timezone: 'Europe/Madrid',
    receipts,
    receiptLines,
    stores,
    products: options.products ?? [product(PRODUCT_ID, 'Leche entera', 'LACTEO')],
    foods: options.foods ?? [],
  };
}

describe('normalización exacta de precios con enteros y BigInt', () => {
  it('reproduce los casos de PriceNormalizer y redondea HALF_UP a 4 decimales', () => {
    expect(
      normalizePriceLine({
        quantityMilli: 3000,
        unit: 'UNIT',
        totalPriceCents: 276,
        unitPriceCents: null,
      }),
    ).toEqual({
      baseUnit: 'UNIT',
      normalizedPriceScaled4: 9200n,
      unitPriceCents: 92,
    });

    expect(
      normalizePriceLine({
        quantityMilli: 647,
        unit: 'KG',
        totalPriceCents: 562,
        unitPriceCents: null,
      }),
    ).toEqual({
      baseUnit: 'KG',
      normalizedPriceScaled4: 86862n,
      unitPriceCents: 869,
    });

    expect(
      normalizePriceLine({
        quantityMilli: 500_000,
        unit: 'G',
        totalPriceCents: 250,
        unitPriceCents: 500,
      }),
    ).toEqual({
      baseUnit: 'KG',
      normalizedPriceScaled4: 50_000n,
      unitPriceCents: 500,
    });

    expect(
      normalizePriceLine({
        quantityMilli: 1500,
        unit: 'L',
        totalPriceCents: 180,
        unitPriceCents: null,
      }).normalizedPriceScaled4,
    ).toBe(12_000n);

    expect(
      normalizePriceLine({
        quantityMilli: 750_000,
        unit: 'ML',
        totalPriceCents: 150,
        unitPriceCents: null,
      }),
    ).toEqual({
      baseUnit: 'L',
      normalizedPriceScaled4: 20_000n,
      unitPriceCents: 0,
    });

    expect(
      normalizePriceLine({
        quantityMilli: 6000,
        unit: 'UNIT',
        totalPriceCents: 100,
        unitPriceCents: null,
      }).normalizedPriceScaled4,
    ).toBe(1667n);

    // 0,01 EUR / 0,064 unidad = 0,15625 -> HALF_UP a 4 decimales = 0,1563.
    expect(
      normalizePriceLine({
        quantityMilli: 64,
        unit: 'UNIT',
        totalPriceCents: 1,
        unitPriceCents: null,
      }).normalizedPriceScaled4,
    ).toBe(1563n);

    // 0,01 EUR / 2 unidades = 0,005 -> HALF_UP a céntimos = 0,01 EUR.
    expect(
      normalizePriceLine({
        quantityMilli: 2000,
        unit: 'UNIT',
        totalPriceCents: 1,
        unitPriceCents: null,
      }).unitPriceCents,
    ).toBe(1);
  });

  it('usa BigInt para importes grandes y rechaza entradas inválidas', () => {
    expect(
      normalizePriceLine({
        quantityMilli: 1,
        unit: 'G',
        totalPriceCents: 9_999_999_999,
        unitPriceCents: 0,
      }).normalizedPriceScaled4,
    ).toBe(999_999_999_900_000_000n);

    expect(() =>
      normalizePriceLine({
        quantityMilli: 0,
        unit: 'UNIT',
        totalPriceCents: 100,
        unitPriceCents: null,
      }),
    ).toThrow(RangeError);
    expect(() =>
      normalizePriceLine({
        quantityMilli: 1000,
        unit: 'UNIT',
        totalPriceCents: -1,
        unitPriceCents: null,
      }),
    ).toThrow(RangeError);
    expect(() =>
      normalizePriceLine({
        quantityMilli: 1000,
        unit: 'UNIT',
        totalPriceCents: 100,
        unitPriceCents: -1,
      }),
    ).toThrow(RangeError);
  });
});

describe('motor de precios con paridad con el backend', () => {
  it('calcula el historial con rango, orden descendente y desempate por receiptLineId', () => {
    const snapshot = snapshotFromSpecs([
      {
        lineId: LINE_2,
        storeId: STORE_2,
        storeName: 'Lidl',
        observedOn: '2025-10-03',
        unit: 'L',
        quantityMilli: 1000,
        totalPriceCents: 110,
        unitPriceCents: 110,
      },
      {
        lineId: LINE_1,
        storeId: STORE_1,
        storeName: 'Mercadona',
        observedOn: '2025-10-02',
        unit: 'L',
        quantityMilli: 1500,
        totalPriceCents: 180,
        unitPriceCents: 120,
      },
      {
        lineId: LINE_3,
        storeId: STORE_1,
        storeName: 'Mercadona',
        observedOn: '2025-10-02',
        unit: 'L',
        quantityMilli: 1000,
        totalPriceCents: 125,
        unitPriceCents: 125,
      },
      {
        lineId: LINE_4,
        storeId: STORE_1,
        storeName: 'Mercadona',
        observedOn: '2025-09-30',
        unit: 'L',
        quantityMilli: 1000,
        totalPriceCents: 90,
        unitPriceCents: 90,
      },
    ]);

    const result = computePriceHistory(snapshot, PRODUCT_ID, {
      from: '2025-10-01',
      to: '2025-10-31',
    });
    expect(result).not.toBeNull();
    if (!result) {
      return;
    }
    expect(result.productName).toBe('Leche entera');
    expect(result.foodGroup).toBe('LACTEO');
    expect(result.from).toBe('2025-10-01');
    expect(result.to).toBe('2025-10-31');
    expect(result.observations.map((entry) => entry.receiptLineId)).toEqual([
      LINE_2,
      LINE_1,
      LINE_3,
    ]);
    expect(result.observations[0]).toMatchObject({
      storeName: 'Lidl',
      observedOn: '2025-10-03',
      unitPriceCents: 110,
      normalizedPriceScaled4: 11_000n,
      baseUnit: 'L',
    });
    expect(result.observations[1].normalizedPriceScaled4).toBe(12_000n);
    expect(result.observations[2].normalizedPriceScaled4).toBe(12_500n);

    const unclassified = computePriceHistory(
      snapshotFromSpecs([], {
        products: [product(NEW_PRODUCT, 'Misterio', null)],
      }),
      NEW_PRODUCT,
    );
    expect(unclassified).toMatchObject({
      productId: NEW_PRODUCT,
      productName: 'Misterio',
      foodGroup: 'SIN_CLASIFICAR',
      from: null,
      to: null,
      observations: [],
    });
  });

  it('ordena los empates de receiptLineId como UUID.compareTo de Java', () => {
    const highBitId = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
    const snapshot = snapshotFromSpecs([
      {
        lineId: LINE_1,
        storeId: STORE_1,
        observedOn: '2025-10-02',
        unit: 'UNIT',
        quantityMilli: 1000,
        totalPriceCents: 100,
      },
      {
        lineId: highBitId,
        storeId: STORE_1,
        observedOn: '2025-10-02',
        unit: 'UNIT',
        quantityMilli: 1000,
        totalPriceCents: 100,
      },
    ]);
    const result = computePriceHistory(snapshot, PRODUCT_ID);
    expect(result?.observations.map((entry) => entry.receiptLineId)).toEqual([highBitId, LINE_1]);
    expect(comparePriceIds(highBitId, LINE_1)).toBeLessThan(0);
  });

  it('compara por tienda y unidad base, calcula medias y marca el más barato', () => {
    const specs: ObservationSpec[] = [
      {
        lineId: LINE_1,
        storeId: STORE_1,
        storeName: 'Mercadona',
        observedOn: '2025-10-01',
        unit: 'L',
        quantityMilli: 1000,
        totalPriceCents: 120,
        unitPriceCents: 120,
      },
      {
        lineId: LINE_2,
        storeId: STORE_1,
        storeName: 'Mercadona',
        observedOn: '2025-10-03',
        unit: 'L',
        quantityMilli: 1000,
        totalPriceCents: 130,
        unitPriceCents: 130,
      },
      {
        lineId: LINE_3,
        storeId: STORE_2,
        storeName: 'Lidl',
        observedOn: '2025-10-02',
        unit: 'L',
        quantityMilli: 1000,
        totalPriceCents: 120,
        unitPriceCents: 120,
      },
      {
        lineId: LINE_4,
        storeId: STORE_2,
        storeName: 'Lidl',
        observedOn: '2025-10-04',
        unit: 'L',
        quantityMilli: 1000,
        totalPriceCents: 110,
        unitPriceCents: 110,
      },
      {
        lineId: LINE_5,
        storeId: STORE_2,
        storeName: 'Lidl',
        observedOn: '2025-10-04',
        unit: 'L',
        quantityMilli: 1000,
        totalPriceCents: 90,
        unitPriceCents: 90,
      },
      {
        lineId: LINE_6,
        storeId: STORE_3,
        storeName: 'Carrefour',
        observedOn: '2025-10-05',
        unit: 'L',
        quantityMilli: 1000,
        totalPriceCents: 110,
        unitPriceCents: 110,
      },
      {
        lineId: LINE_7,
        storeId: STORE_3,
        storeName: 'Carrefour',
        observedOn: '2025-10-06',
        unit: 'UNIT',
        quantityMilli: 1000,
        totalPriceCents: 100,
        unitPriceCents: 100,
      },
    ];
    const snapshot = snapshotFromSpecs(specs, {
      products: [product(PRODUCT_ID, 'Leche entera', 'LACTEO')],
    });
    const result = computePriceComparison(snapshot, PRODUCT_ID);
    expect(result).not.toBeNull();
    if (!result) {
      return;
    }
    expect(result.groups.map((group) => group.baseUnit)).toEqual(['L', 'UNIT']);

    const litres = result.groups[0];
    expect(litres.cheapestNormalizedPriceScaled4).toBe(11_000n);
    expect(litres.stores.map((store) => store.storeName)).toEqual([
      'Lidl',
      'Carrefour',
      'Mercadona',
    ]);

    const lidl = litres.stores[0];
    expect(lidl).toMatchObject({
      storeId: STORE_2,
      latestNormalizedPriceScaled4: 11_000n,
      latestUnitPriceCents: 110,
      latestObservedOn: '2025-10-04',
      averageNormalizedPriceScaled4: 10_667n,
      observationCount: 3,
      cheapest: true,
    });
    const carrefour = litres.stores[1];
    expect(carrefour.cheapest).toBe(true);
    expect(carrefour.latestNormalizedPriceScaled4).toBe(11_000n);
    const mercadona = litres.stores[2];
    expect(mercadona).toMatchObject({
      latestNormalizedPriceScaled4: 13_000n,
      averageNormalizedPriceScaled4: 12_500n,
      observationCount: 2,
      cheapest: false,
    });

    const units = result.groups[1];
    expect(units.cheapestNormalizedPriceScaled4).toBe(10_000n);
    expect(units.stores).toHaveLength(1);
    expect(units.stores[0].cheapest).toBe(true);

    expect(computePriceComparison(snapshot, NEW_PRODUCT)).toBeNull();
  });

  it('redondea la media de precios normalizados HALF_UP a 4 decimales', () => {
    const snapshot = snapshotFromSpecs([
      {
        lineId: LINE_1,
        storeId: STORE_1,
        observedOn: '2025-10-01',
        unit: 'UNIT',
        quantityMilli: 100_000,
        totalPriceCents: 10_001,
        unitPriceCents: 100,
      },
      {
        lineId: LINE_2,
        storeId: STORE_1,
        observedOn: '2025-10-02',
        unit: 'UNIT',
        quantityMilli: 100_000,
        totalPriceCents: 10_000,
        unitPriceCents: 100,
      },
    ]);
    const result = computePriceComparison(snapshot, PRODUCT_ID);
    expect(result?.groups[0].stores[0]).toMatchObject({
      latestNormalizedPriceScaled4: 10_000n,
      averageNormalizedPriceScaled4: 10_001n,
      observationCount: 2,
      cheapest: true,
    });
  });

  it('calcula el gasto mensual por tienda y grupo con total exacto', () => {
    const snapshot = snapshotFromSpecs(
      [
        {
          lineId: LINE_1,
          productId: PRODUCT_ID,
          storeId: STORE_1,
          storeName: 'Mercadona',
          observedOn: '2025-10-02',
          unit: 'KG',
          quantityMilli: 1000,
          totalPriceCents: 250,
          unitPriceCents: 250,
        },
        {
          lineId: LINE_2,
          productId: OTHER_PRODUCT,
          storeId: STORE_2,
          storeName: 'Lidl',
          observedOn: '2025-10-03',
          unit: 'UNIT',
          quantityMilli: 1000,
          totalPriceCents: 450,
          unitPriceCents: 450,
        },
        {
          lineId: LINE_3,
          productId: PRODUCT_ID,
          storeId: STORE_1,
          storeName: 'Mercadona',
          observedOn: '2025-10-20',
          unit: 'KG',
          quantityMilli: 1000,
          totalPriceCents: 100,
          unitPriceCents: 100,
        },
        {
          lineId: LINE_4,
          productId: PRODUCT_ID,
          storeId: STORE_1,
          storeName: 'Mercadona',
          observedOn: '2025-09-30',
          unit: 'KG',
          quantityMilli: 1000,
          totalPriceCents: 999,
          unitPriceCents: 999,
        },
        {
          lineId: LINE_5,
          productId: THIRD_PRODUCT,
          storeId: STORE_2,
          storeName: 'Lidl',
          observedOn: '2025-10-31',
          unit: 'KG',
          quantityMilli: 1000,
          totalPriceCents: 300,
          unitPriceCents: 300,
        },
      ],
      {
        products: [product(PRODUCT_ID, 'Leche', 'LACTEO'), product(THIRD_PRODUCT, 'Pan', 'CEREAL')],
      },
    );

    const result = computeMonthlySpending(snapshot, { month: '2025-10', now: NOW });
    expect(result.month).toBe('2025-10');
    expect(result.from).toBe('2025-10-01');
    expect(result.to).toBe('2025-10-31');
    expect(result.totalCents).toBe(1100);
    expect(result.lineCount).toBe(4);
    expect(result.byStore).toEqual([
      { storeId: STORE_2, storeName: 'Lidl', totalCents: 750 },
      { storeId: STORE_1, storeName: 'Mercadona', totalCents: 350 },
    ]);
    expect(result.byGroup).toEqual([
      { group: 'CEREAL', totalCents: 300 },
      { group: 'LACTEO', totalCents: 350 },
      { group: 'SIN_CLASIFICAR', totalCents: 450 },
    ]);
  });

  it('ordena los grupos en orden canónico y las tiendas por importe descendente', () => {
    const allGroups: (FoodGroup | null)[] = [...FOOD_GROUPS, null];
    const products = allGroups.map((group, index) =>
      product(uuid(300 + index), `Producto ${index}`, group),
    );
    const specs: ObservationSpec[] = allGroups.map((_, index) => {
      const productIndex = allGroups.length - 1 - index;
      return {
        lineId: uuid(400 + productIndex),
        productId: products[productIndex].id,
        storeId: STORE_1,
        storeName: 'Mercadona',
        observedOn: '2025-10-10',
        unit: 'UNIT',
        quantityMilli: 1000,
        totalPriceCents: (productIndex + 1) * 100,
      };
    });
    const snapshot = snapshotFromSpecs(specs, { products });
    const result = computeMonthlySpending(snapshot, { month: '2025-10', now: NOW });
    expect(result.byGroup.map((group) => group.group)).toEqual([
      'FRUTA',
      'VERDURA',
      'PROTEINA',
      'CEREAL',
      'LEGUMBRE',
      'LACTEO',
      'GRASA',
      'PLATO_PREPARADO',
      'OTROS',
      'SIN_CLASIFICAR',
    ]);
  });

  it('resuelve el mes por defecto en la zona horaria del hogar y valida rangos/meses', () => {
    const snapshot = snapshotFromSpecs([
      {
        lineId: LINE_1,
        storeId: STORE_1,
        storeName: 'Mercadona',
        observedOn: '2025-11-01',
        unit: 'UNIT',
        quantityMilli: 1000,
        totalPriceCents: 100,
      },
    ]);

    const november = computeMonthlySpending(snapshot, {
      month: null,
      now: '2025-10-31T23:30:00.000Z',
    });
    expect(november.month).toBe('2025-11');
    expect(november.from).toBe('2025-11-01');
    expect(november.to).toBe('2025-11-30');
    expect(november.totalCents).toBe(100);
    expect(november.lineCount).toBe(1);

    const october = computeMonthlySpending(snapshot, {
      month: null,
      now: '2025-10-31T22:30:00.000Z',
    });
    expect(october.month).toBe('2025-10');
    expect(october.totalCents).toBe(0);
    expect(october.lineCount).toBe(0);
    expect(october.byStore).toEqual([]);
    expect(october.byGroup).toEqual([]);

    expect(localMonthOfInstant('2026-01-01T00:30:00.000Z', 'Europe/Madrid')).toBe('2026-01');
    expect(resolvePriceMonth('2028-02', NOW, 'Europe/Madrid')).toBe('2028-02');
    expect(priceMonthBounds('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(priceMonthBounds('2027-02')).toEqual({ from: '2027-02-01', to: '2027-02-28' });

    const empty = snapshotFromSpecs([]);
    const leapEmpty = computeMonthlySpending(empty, { month: '2028-02', now: NOW });
    expect(leapEmpty).toEqual({
      month: '2028-02',
      from: '2028-02-01',
      to: '2028-02-29',
      totalCents: 0,
      lineCount: 0,
      byStore: [],
      byGroup: [],
    });

    expect(() => resolvePriceMonth('2025-13', NOW, 'UTC')).toThrow(InvalidPriceMonthError);
    expect(() => resolvePriceMonth('2025-1', NOW, 'UTC')).toThrow(InvalidPriceMonthError);
    expect(() => resolvePriceMonth('2025-10-01', NOW, 'UTC')).toThrow(InvalidPriceMonthError);
    expect(() => computeMonthlySpending(empty, { month: '2025-13', now: NOW })).toThrow(
      InvalidPriceMonthError,
    );

    expect(resolvePriceRange(null, undefined)).toEqual({ from: null, to: null });
    expect(resolvePriceRange('', '  ')).toEqual({ from: null, to: null });
    expect(resolvePriceRange('2025-10-01', '2025-10-31')).toEqual({
      from: '2025-10-01',
      to: '2025-10-31',
    });
    expect(() => resolvePriceRange('2025-10-02', '2025-10-01')).toThrow(InvalidPriceRangeError);
    expect(() => resolvePriceRange('2025-02-30', null)).toThrow(InvalidPriceRangeError);
    expect(() => resolvePriceRange('no-es-fecha', null)).toThrow(InvalidPriceRangeError);
    expect(() =>
      computePriceHistory(empty, PRODUCT_ID, { from: '2025-10-02', to: '2025-10-01' }),
    ).toThrow(InvalidPriceRangeError);
    expect(() => computePriceComparison(empty, PRODUCT_ID, { to: '2025-02-30' })).toThrow(
      InvalidPriceRangeError,
    );
  });

  it('devuelve vacío cuando un producto existe en el hogar sin observaciones', () => {
    const snapshot = snapshotFromSpecs([]);
    expect(computePriceHistory(snapshot, PRODUCT_ID)).toEqual({
      productId: PRODUCT_ID,
      productName: 'Leche entera',
      foodGroup: 'LACTEO',
      from: null,
      to: null,
      observations: [],
    });
    expect(computePriceComparison(snapshot, PRODUCT_ID)).toEqual({
      productId: PRODUCT_ID,
      productName: 'Leche entera',
      foodGroup: 'LACTEO',
      from: null,
      to: null,
      groups: [],
    });
  });
});

describe('construcción local, resolución de grupo y exclusiones', () => {
  it('construye observaciones solo de líneas confirmadas del hogar y aplica respaldos de tienda/producto', () => {
    const receipts: PriceReceiptRecord[] = [
      receipt('r-good', { storeId: STORE_1, storeName: 'Vieja', purchasedAt: '2025-10-02' }),
      receipt('r-fallback', {
        storeId: STORE_2,
        storeName: 'Lidl',
        purchasedAt: '2025-10-03',
      }),
      receipt('r-both', {
        storeId: STORE_2,
        storeName: 'Lidl',
        purchasedAt: '2025-10-04',
      }),
      receipt('r-pending', {
        localStatus: 'CONFIRM_PENDING',
        purchasedAt: '2025-10-02',
      }),
      receipt('r-error', { localStatus: 'ERROR', purchasedAt: '2025-10-02' }),
      receipt('r-review', { localStatus: 'PENDING_REVIEW', purchasedAt: '2025-10-02' }),
      receipt('r-parse', { localStatus: 'PENDING_PARSE', purchasedAt: '2025-10-02' }),
      receipt('r-foreign', {
        householdId: OTHER_HOUSEHOLD,
        storeId: STORE_3,
        storeName: 'Ajena',
        purchasedAt: '2025-10-02',
      }),
      receipt('r-no-store', { storeId: null, purchasedAt: '2025-10-02' }),
      receipt('r-no-date', { storeId: STORE_1, purchasedAt: null }),
      receipt('r-bad-date', { storeId: STORE_1, purchasedAt: '2025-02-30' }),
    ];
    const receiptLines: PriceReceiptLineRecord[] = [
      line(LINE_1, 'r-good', { matchedProductId: PRODUCT_ID }),
      line(LINE_2, 'r-fallback', {
        matchedProductId: null,
        newProductId: NEW_PRODUCT,
      }),
      line(LINE_3, 'r-both', {
        matchedProductId: PRODUCT_ID,
        newProductId: NEW_PRODUCT,
      }),
      line(LINE_4, 'r-pending'),
      line(LINE_5, 'r-error'),
      line(LINE_6, 'r-review'),
      line(LINE_7, 'r-parse'),
      line(uuid(31), 'r-foreign', { matchedProductId: OTHER_PRODUCT }),
      line(uuid(32), 'r-no-store'),
      line(uuid(33), 'r-no-date'),
      line(uuid(34), 'r-bad-date'),
      line(uuid(35), 'r-good', {
        matchedProductId: null,
        newProductId: null,
      }),
    ];
    const snapshot: PricesLocalSnapshot = {
      householdId: HOUSEHOLD,
      timezone: 'Europe/Madrid',
      receipts,
      receiptLines,
      stores: [
        { id: STORE_1, householdId: HOUSEHOLD, name: 'Mercadona' },
        { id: STORE_3, householdId: OTHER_HOUSEHOLD, name: 'Tienda ajena' },
      ],
      products: [
        product(PRODUCT_ID, 'Producto activo', 'FRUTA'),
        product(NEW_PRODUCT, 'Producto nuevo', 'CEREAL'),
        product(OTHER_PRODUCT, 'Producto ajeno', 'OTROS', null, {
          householdId: OTHER_HOUSEHOLD,
        }),
      ],
      foods: [],
    };

    const observations = buildPriceObservations(snapshot);
    expect(observations.map((observation) => observation.receiptLineId)).toEqual([
      LINE_1,
      LINE_2,
      LINE_3,
    ]);
    expect(observations[0]).toMatchObject({
      storeName: 'Mercadona',
      productId: PRODUCT_ID,
      observedOn: '2025-10-02',
    });
    expect(observations[1]).toMatchObject({
      storeName: 'Lidl',
      productId: NEW_PRODUCT,
    });
    expect(observations[2].productId).toBe(PRODUCT_ID);

    expect(computePriceHistory(snapshot, OTHER_PRODUCT)).toBeNull();
    expect(computePriceHistory({ ...snapshot, products: [] }, PRODUCT_ID)).toBeNull();
  });

  it('lista productos con precios, resuelve último precio y busca sin acentos', () => {
    const snapshot = snapshotFromSpecs(
      [
        {
          lineId: LINE_1,
          productId: PRODUCT_ID,
          storeId: STORE_1,
          observedOn: '2025-10-02',
          unit: 'L',
          quantityMilli: 1000,
          totalPriceCents: 120,
          unitPriceCents: 120,
        },
        {
          lineId: LINE_2,
          productId: PRODUCT_ID,
          storeId: STORE_1,
          observedOn: '2025-10-02',
          unit: 'L',
          quantityMilli: 1000,
          totalPriceCents: 130,
          unitPriceCents: 130,
        },
        {
          lineId: LINE_3,
          productId: OTHER_PRODUCT,
          storeId: STORE_2,
          observedOn: '2025-10-03',
          unit: 'UNIT',
          quantityMilli: 1000,
          totalPriceCents: 180,
          unitPriceCents: 180,
        },
      ],
      {
        products: [
          product(PRODUCT_ID, 'Leche entera', 'LACTEO'),
          product(OTHER_PRODUCT, 'Pan', 'CEREAL', null, {
            deletedAt: '2026-01-01T00:00:00.000Z',
          }),
          product(THIRD_PRODUCT, 'Sin compras', 'FRUTA'),
        ],
      },
    );

    const products = listPricedProducts(snapshot);
    expect(products.map((item) => item.productName)).toEqual(['Leche entera', 'Pan']);
    expect(products[0]).toMatchObject({
      productId: PRODUCT_ID,
      foodGroup: 'LACTEO',
      latestObservedOn: '2025-10-02',
      latestNormalizedPriceScaled4: 12_000n,
      latestUnitPriceCents: 120,
      latestBaseUnit: 'L',
      observationCount: 2,
    });
    expect(products[1]).toMatchObject({
      productId: OTHER_PRODUCT,
      foodGroup: 'CEREAL',
      latestObservedOn: '2025-10-03',
      latestNormalizedPriceScaled4: 18_000n,
      latestBaseUnit: 'UNIT',
      observationCount: 1,
    });

    expect(filterPricedProducts(products, 'leche').map((item) => item.productId)).toEqual([
      PRODUCT_ID,
    ]);
    expect(filterPricedProducts(products, ' PAN ').map((item) => item.productId)).toEqual([
      OTHER_PRODUCT,
    ]);
    expect(filterPricedProducts(products, '')).toHaveLength(2);
    expect(filterPricedProducts(products, 'inexistente')).toEqual([]);
  });

  it('desplaza meses y formatea día/mes localizados es/en', () => {
    expect(shiftPriceMonth('2025-01', -1)).toBe('2024-12');
    expect(shiftPriceMonth('2025-12', 1)).toBe('2026-01');
    expect(shiftPriceMonth('2024-02', 0)).toBe('2024-02');
    expect(() => shiftPriceMonth('2025-13', 1)).toThrow(InvalidPriceMonthError);

    expect(formatPriceDay('2025-10-03', 'es')).toBe('3 oct 2025');
    expect(formatPriceDay('2025-10-03', 'en')).toBe('Oct 3, 2025');
    expect(formatPriceMonth('2025-10', 'es')).toBe('Octubre de 2025');
    expect(formatPriceMonth('2025-10', 'en')).toBe('October 2025');
  });

  it('resuelve el grupo por catálogo, luego producto y luego SIN_CLASIFICAR, incluso borrado', () => {
    const catalogFoodProduct = product(PRODUCT_ID, 'Manzana', 'OTROS', 'food-fruta');
    const fallbackProduct = product(NEW_PRODUCT, 'Pan', 'CEREAL', null, {
      deletedAt: '2026-01-01T00:00:00.000Z',
    });
    const unclassifiedProduct = product(OTHER_PRODUCT, 'Misterio', null);
    const missingCatalogProduct = product(uuid(5), 'Proteína', 'PROTEINA', 'missing-food');
    const snapshot = snapshotFromSpecs(
      [
        {
          lineId: LINE_1,
          productId: PRODUCT_ID,
          storeId: STORE_1,
          observedOn: '2025-10-02',
          unit: 'UNIT',
          quantityMilli: 1000,
          totalPriceCents: 100,
        },
        {
          lineId: LINE_2,
          productId: NEW_PRODUCT,
          storeId: STORE_1,
          observedOn: '2025-10-03',
          unit: 'UNIT',
          quantityMilli: 1000,
          totalPriceCents: 200,
        },
      ],
      {
        products: [catalogFoodProduct, fallbackProduct, unclassifiedProduct, missingCatalogProduct],
        foods: [{ id: 'food-fruta', foodGroup: 'FRUTA' }],
      },
    );

    expect(resolvePriceProductInfo(snapshot, PRODUCT_ID)?.foodGroup).toBe('FRUTA');
    expect(resolvePriceProductInfo(snapshot, NEW_PRODUCT)?.foodGroup).toBe('CEREAL');
    expect(resolvePriceProductInfo(snapshot, OTHER_PRODUCT)?.foodGroup).toBe('SIN_CLASIFICAR');
    expect(resolvePriceProductInfo(snapshot, uuid(5))?.foodGroup).toBe('PROTEINA');

    const deletedHistory = computePriceHistory(snapshot, NEW_PRODUCT);
    expect(deletedHistory).toMatchObject({
      productName: 'Pan',
      foodGroup: 'CEREAL',
    });
    expect(deletedHistory?.observations).toHaveLength(1);
  });
});

describe('formato y etiquetas es/en de precios', () => {
  it('formatea importes y precios normalizados con € y unidad base', () => {
    expect(formatPriceCents(250, 'es')).toBe('2,50 €');
    expect(formatPriceCents(250, 'en')).toBe('€2.50');
    expect(formatPriceCents(0, 'es')).toBe('0,00 €');

    expect(formatNormalizedPrice(50_000n, 'KG', 'es')).toBe('5,00 €/kg');
    expect(formatNormalizedPrice(50_000n, 'KG', 'en')).toBe('€5.00/kg');
    expect(formatNormalizedPrice(12_000n, 'L', 'es')).toBe('1,20 €/L');
    expect(formatNormalizedPrice(12_000n, 'L', 'en-GB')).toBe('€1.20/L');
    expect(formatNormalizedPrice(6_700n, 'UNIT', 'es')).toBe('0,67 €/ud');
    expect(formatNormalizedPrice(6_700n, 'UNIT', 'en')).toBe('€0.67/unit');
    expect(formatNormalizedPrice(10_667n, 'KG', 'es')).toBe('1,0667 €/kg');
  });

  it('etiqueta grupos, unidades base y estado de comparación con textos es/en', () => {
    expect(priceGroupLabelKey('FRUTA')).toBe('prices.groups.FRUTA');
    expect(priceGroupLabelKey('PLATO_PREPARADO')).toBe('prices.groups.PLATO_PREPARADO');
    expect(priceGroupLabelKey('SIN_CLASIFICAR')).toBe('prices.groups.SIN_CLASIFICAR');
    expect(priceComparisonRankLabelKey('SINGLE_STORE')).toBe('prices.comparisonRank.SINGLE_STORE');
    expect(priceComparisonRankLabelKey('CHEAPEST')).toBe('prices.comparisonRank.CHEAPEST');
    expect(priceComparisonRankLabelKey('MORE_EXPENSIVE')).toBe(
      'prices.comparisonRank.MORE_EXPENSIVE',
    );

    expect(es.prices.groups).toMatchObject({
      FRUTA: 'Fruta',
      PLATO_PREPARADO: 'Plato preparado',
      SIN_CLASIFICAR: 'Sin clasificar',
    });
    expect(en.prices.groups).toMatchObject({
      FRUTA: 'Fruit',
      PLATO_PREPARADO: 'Prepared dish',
      SIN_CLASIFICAR: 'Unclassified',
    });
    expect(es.prices.comparisonRank).toMatchObject({
      SINGLE_STORE: 'Solo una tienda',
      CHEAPEST: 'Más barata',
      MORE_EXPENSIVE: 'Más cara',
    });
    expect(en.prices.comparisonRank).toMatchObject({
      SINGLE_STORE: 'Only one store',
      CHEAPEST: 'Cheapest',
      MORE_EXPENSIVE: 'More expensive',
    });

    expect(priceBaseUnitLabel('KG', 'es')).toBe('kg');
    expect(priceBaseUnitLabel('L', 'en')).toBe('L');
    expect(priceBaseUnitLabel('UNIT', 'es')).toBe('ud');
    expect(priceBaseUnitLabel('UNIT', 'en')).toBe('unit');

    expect(priceComparisonRank(true, 1)).toBe('SINGLE_STORE');
    expect(priceComparisonRank(true, 2)).toBe('CHEAPEST');
    expect(priceComparisonRank(false, 2)).toBe('MORE_EXPENSIVE');
  });
});
