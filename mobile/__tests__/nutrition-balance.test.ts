import type { FoodGroup } from '@/src/features/catalog/domain/catalog';
import { FOOD_GROUPS } from '@/src/features/catalog/domain/catalog';
import type { ItemKind, MovementType, Unit } from '@/src/features/inventory/domain/types';
import {
  addCalendarDays,
  calendarDaysBetween,
  InvalidNutritionPeriodError,
  isValidIsoCalendarDate,
  localDateOfInstant,
  mondayWeekStart,
  resolveNutritionWeek,
  weekdayMondayFirst,
} from '@/src/features/nutrition/domain/nutritionCalendar';
import {
  computeNutritionBalance,
  toNutritionBalanceResponse,
  type NutritionBalanceInput,
  type NutritionBalanceItem,
  type NutritionBalanceMovement,
  type NutritionBalanceProduct,
  type NutritionBalanceResult,
} from '@/src/features/nutrition/domain/nutritionBalance';
import type {
  NutritionServing,
  NutritionTargets,
} from '@/src/features/nutrition/domain/nutritionTargets';

const HOUSEHOLD = '11111111-1111-4111-8111-111111111111';
const OTHER_HOUSEHOLD = '22222222-2222-4222-8222-222222222222';
const MADRID = 'Europe/Madrid';

const BASE_CONFIG: Record<FoodGroup, { target: number; serving: [number, number, number] }> = {
  FRUTA: { target: 14, serving: [120, 120, 1] },
  VERDURA: { target: 21, serving: [150, 150, 1] },
  PROTEINA: { target: 7, serving: [100, 100, 1] },
  CEREAL: { target: 14, serving: [60, 60, 1] },
  LEGUMBRE: { target: 4, serving: [70, 70, 1] },
  LACTEO: { target: 7, serving: [250, 250, 1] },
  GRASA: { target: 7, serving: [15, 15, 1] },
  PLATO_PREPARADO: { target: 3, serving: [300, 300, 1] },
  OTROS: { target: 0, serving: [100, 100, 1] },
};

function buildTargets(
  overrides: Partial<
    Record<FoodGroup, { target?: number; serving?: Partial<NutritionServing> }>
  > = {},
): NutritionTargets {
  return {
    version: '1',
    updatedAt: '2026-01-01T00:00:00Z',
    groups: FOOD_GROUPS.map((group) => {
      const base = BASE_CONFIG[group];
      const override = overrides[group];
      const servingOverride = override?.serving;
      return {
        group,
        weeklyTargetRations: override?.target ?? base.target,
        serving: {
          grams:
            servingOverride && 'grams' in servingOverride
              ? (servingOverride.grams ?? null)
              : base.serving[0],
          milliliters:
            servingOverride && 'milliliters' in servingOverride
              ? (servingOverride.milliliters ?? null)
              : base.serving[1],
          units:
            servingOverride && 'units' in servingOverride
              ? (servingOverride.units ?? null)
              : base.serving[2],
        },
      };
    }),
  };
}

function makeItem(id: string, overrides: Partial<NutritionBalanceItem> = {}): NutritionBalanceItem {
  return {
    id,
    householdId: HOUSEHOLD,
    productId: null,
    kind: 'INGREDIENT',
    unit: 'UNIT',
    portions: null,
    ...overrides,
  };
}

function makeProduct(
  id: string,
  overrides: Partial<NutritionBalanceProduct> = {},
): NutritionBalanceProduct {
  return {
    id,
    householdId: HOUSEHOLD,
    catalogFoodId: null,
    foodGroup: null,
    ...overrides,
  };
}

function movement(
  itemId: string,
  type: MovementType,
  quantity: number | null,
  createdAt: string,
  overrides: Partial<NutritionBalanceMovement> = {},
): NutritionBalanceMovement {
  return {
    id: `movement-${Math.random().toString(36).slice(2)}`,
    householdId: HOUSEHOLD,
    itemId,
    type,
    quantityDeltaMilli: quantity === null ? null : Math.round(quantity * 1000),
    createdAt,
    ...overrides,
  };
}

function consume(itemId: string, quantity: number, createdAt: string): NutritionBalanceMovement {
  return movement(itemId, 'CONSUME', -quantity, createdAt);
}

function baseInput(overrides: Partial<NutritionBalanceInput> = {}): NutritionBalanceInput {
  return {
    householdId: HOUSEHOLD,
    now: '2026-01-12T10:00:00.000Z',
    timeZone: MADRID,
    weekStart: '2026-01-05',
    targets: buildTargets(),
    movements: [],
    items: [],
    products: [],
    foods: [],
    ...overrides,
  };
}

function groupOf(result: NutritionBalanceResult, group: FoodGroup) {
  const found = result.groups.find((entry) => entry.group === group);
  if (!found) {
    throw new Error(`No existe el grupo ${group}`);
  }
  return found;
}

describe('calendario semanal de dieta: aritmética local pura', () => {
  it('suma días con años bisiestos, fin de año y cambios de mes', () => {
    expect(addCalendarDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addCalendarDays('2028-02-29', 1)).toBe('2028-03-01');
    expect(addCalendarDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addCalendarDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addCalendarDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(addCalendarDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(calendarDaysBetween('2026-12-31', '2027-01-01')).toBe(1);
    expect(calendarDaysBetween('2028-02-28', '2028-03-01')).toBe(2);
    expect(isValidIsoCalendarDate('2028-02-29')).toBe(true);
    expect(isValidIsoCalendarDate('2026-02-29')).toBe(false);
    expect(isValidIsoCalendarDate('2026-13-01')).toBe(false);
    expect(weekdayMondayFirst('2026-01-05')).toBe(0);
    expect(weekdayMondayFirst('2026-01-11')).toBe(6);
    expect(mondayWeekStart('2027-01-01')).toBe('2026-12-28');
  });

  it('convierte instantes al día local del hogar sin depender de la zona del dispositivo', () => {
    expect(localDateOfInstant('2026-06-01T22:30:00.000Z', MADRID)).toBe('2026-06-02');
    expect(localDateOfInstant('2026-06-01T22:30:00.000Z', 'UTC')).toBe('2026-06-01');
    expect(localDateOfInstant('2026-06-01T22:30:00.000Z', 'America/New_York')).toBe('2026-06-01');
    // Cambio de hora de verano (29/03/2026) y de invierno (25/10/2026) en Madrid.
    expect(localDateOfInstant('2026-03-29T22:30:00.000Z', MADRID)).toBe('2026-03-30');
    expect(localDateOfInstant('2026-10-25T22:30:00.000Z', MADRID)).toBe('2026-10-25');
    expect(localDateOfInstant('2026-10-25T23:30:00.000Z', MADRID)).toBe('2026-10-26');
  });

  it('resuelve semanas naturales con bisiesto, fin de año y límite de 4 semanas atrás', () => {
    expect(resolveNutritionWeek('2028-02-29')).toEqual({
      weekStart: '2028-02-28',
      weekEnd: '2028-03-05',
      inProgress: true,
      elapsedDays: 2,
    });
    expect(resolveNutritionWeek('2027-01-01')).toEqual({
      weekStart: '2026-12-28',
      weekEnd: '2027-01-03',
      inProgress: true,
      elapsedDays: 5,
    });
    expect(resolveNutritionWeek('2026-04-02', '2026-03-02')).toEqual({
      weekStart: '2026-03-02',
      weekEnd: '2026-03-08',
      inProgress: false,
      elapsedDays: 7,
    });
    expect(() => resolveNutritionWeek('2026-04-02', '2026-02-23')).toThrow(
      InvalidNutritionPeriodError,
    );
    expect(() => resolveNutritionWeek('2026-04-02', '2026-03-31')).toThrow(
      InvalidNutritionPeriodError,
    );
    expect(() => resolveNutritionWeek('2026-04-02', '2026-04-06')).toThrow(
      InvalidNutritionPeriodError,
    );
    expect(() => resolveNutritionWeek('2026-04-02', '2026-02-30')).toThrow(
      InvalidNutritionPeriodError,
    );
  });
});

describe('motor puro de equilibrio semanal', () => {
  it('devuelve todos los grupos vacíos con objetivos completos y sin avisos', () => {
    const result = computeNutritionBalance(baseInput());

    expect(result.weekStart).toBe('2026-01-05');
    expect(result.weekEnd).toBe('2026-01-11');
    expect(result.inProgress).toBe(false);
    expect(result.elapsedDays).toBe(7);
    expect(result.groups.map((group) => group.group)).toEqual([...FOOD_GROUPS]);
    for (const group of result.groups) {
      expect(group.rations).toBe(0);
      expect(group.status).toBe(group.targetRations === 0 ? 'BALANCED' : 'LOW');
    }
    expect(result.unclassifiedRations).toBe(0);
    expect(result.totals).toEqual({
      classifiedRations: 0,
      unclassifiedRations: 0,
      totalRations: 0,
      targetRations: 77,
    });
    expect(result.warnings).toEqual([]);
  });

  it('resuelve catálogo antes que grupo de producto, luego respaldo y SIN_CLASIFICAR', () => {
    const items = [
      makeItem('item-catalog', { productId: 'product-catalog', unit: 'UNIT' }),
      makeItem('item-fallback', { productId: 'product-fallback', unit: 'G' }),
      makeItem('item-unknown', { productId: 'product-unknown', unit: 'G' }),
    ];
    const products = [
      makeProduct('product-catalog', {
        catalogFoodId: 'food-fruit',
        foodGroup: 'PROTEINA',
      }),
      makeProduct('product-fallback', {
        catalogFoodId: 'missing-food',
        foodGroup: 'PROTEINA',
      }),
      makeProduct('product-unknown'),
    ];
    const result = computeNutritionBalance(
      baseInput({
        items,
        products,
        foods: [{ id: 'food-fruit', foodGroup: 'FRUTA' }],
        movements: [
          consume('item-catalog', 2, '2026-01-05T12:00:00.000Z'),
          consume('item-fallback', 100, '2026-01-06T12:00:00.000Z'),
          consume('item-unknown', 250, '2026-01-07T12:00:00.000Z'),
        ],
      }),
    );

    expect(groupOf(result, 'FRUTA').rations).toBe(2);
    expect(groupOf(result, 'PROTEINA').rations).toBe(1);
    expect(groupOf(result, 'OTROS').rations).toBe(0);
    expect(result.unclassifiedRations).toBe(2.5);
    expect(result.totals.classifiedRations).toBe(3);
    expect(result.totals.totalRations).toBe(5.5);
    expect(result.warnings).toEqual([{ code: 'UNCLASSIFIED_CONSUMPTIONS', count: 1 }]);
  });

  it('convierte G, KG, ML, L y UNIT con las equivalencias configuradas', () => {
    const units: Array<[Unit, number]> = [
      ['G', 240],
      ['KG', 0.24],
      ['ML', 240],
      ['L', 0.24],
      ['UNIT', 2],
    ];
    const items = units.map(([unit], index) =>
      makeItem(`item-${index}`, { productId: 'product-fruit', unit }),
    );
    const result = computeNutritionBalance(
      baseInput({
        items,
        products: [makeProduct('product-fruit', { foodGroup: 'FRUTA' })],
        movements: units.map(([, quantity], index) =>
          consume(`item-${index}`, quantity, `2026-01-0${5 + index}T12:00:00.000Z`),
        ),
      }),
    );

    expect(groupOf(result, 'FRUTA').rations).toBe(10);
    expect(result.totals.classifiedRations).toBe(10);
  });

  it('redondea raciones a 3 decimales HALF_UP', () => {
    const result = computeNutritionBalance(
      baseInput({
        items: [makeItem('item-cereal', { productId: 'product-cereal', unit: 'G' })],
        products: [makeProduct('product-cereal', { foodGroup: 'CEREAL' })],
        movements: [consume('item-cereal', 100, '2026-01-06T12:00:00.000Z')],
      }),
    );

    expect(groupOf(result, 'CEREAL').rations).toBe(1.667);
    expect(groupOf(result, 'CEREAL').status).toBe('LOW');
    expect(result.totals.classifiedRations).toBe(1.667);
  });

  it('usa portions de platos preparados sobre el lote original y no cuenta DISCARD', () => {
    const result = computeNutritionBalance(
      baseInput({
        items: [
          makeItem('dish-portions', {
            kind: 'PREPARED_DISH',
            unit: 'UNIT',
            portions: 4,
          }),
          makeItem('dish-grams', { kind: 'PREPARED_DISH', unit: 'G', portions: 3 }),
          makeItem('dish-plain', { kind: 'PREPARED_DISH', unit: 'UNIT' }),
        ],
        movements: [
          movement('dish-portions', 'ADD', 4, '2026-01-05T08:00:00.000Z'),
          consume('dish-portions', 1, '2026-01-05T12:00:00.000Z'),
          consume('dish-portions', 1, '2026-01-06T12:00:00.000Z'),
          movement('dish-portions', 'DISCARD', -1, '2026-01-07T12:00:00.000Z'),
          movement('dish-grams', 'ADD', 900, '2026-01-05T08:00:00.000Z'),
          consume('dish-grams', 300, '2026-01-05T12:00:00.000Z'),
          movement('dish-plain', 'ADD', 2, '2026-01-05T08:00:00.000Z'),
          consume('dish-plain', 1, '2026-01-05T12:00:00.000Z'),
        ],
      }),
    );

    // 2 consumos de 1/4 de un plato de 4 raciones + 300 g de 900 g con 3 raciones + 1 UNIT.
    expect(groupOf(result, 'PLATO_PREPARADO').rations).toBe(4);
    expect(groupOf(result, 'PLATO_PREPARADO').status).toBe('HIGH');
    expect(result.warnings).toEqual([]);
  });

  it('filtra por hogar, rango local lunes-domingo y solo movimientos CONSUME', () => {
    const result = computeNutritionBalance(
      baseInput({
        items: [
          makeItem('item-fruit', { productId: 'product-fruit' }),
          makeItem('item-foreign', {
            householdId: OTHER_HOUSEHOLD,
            productId: 'product-fruit',
          }),
        ],
        products: [makeProduct('product-fruit', { foodGroup: 'FRUTA' })],
        movements: [
          consume('item-fruit', 1, '2026-01-04T22:30:00.000Z'),
          consume('item-fruit', 1, '2026-01-04T23:30:00.000Z'),
          consume('item-fruit', 1, '2026-01-11T22:59:00.000Z'),
          consume('item-fruit', 1, '2026-01-11T23:00:00.000Z'),
          movement('item-fruit', 'DISCARD', -2, '2026-01-06T12:00:00.000Z'),
          movement('item-fruit', 'ADJUST', 1, '2026-01-06T12:00:00.000Z'),
          movement('item-fruit', 'MOVE', null, '2026-01-06T12:00:00.000Z'),
          movement('item-foreign', 'CONSUME', -5, '2026-01-06T12:00:00.000Z', {
            householdId: OTHER_HOUSEHOLD,
          }),
        ],
      }),
    );

    expect(groupOf(result, 'FRUTA').rations).toBe(2);
    expect(result.unclassifiedRations).toBe(0);
    expect(result.warnings).toEqual([]);
  });

  it('está EN CURSO de lunes a jueves y evalúa desde el viernes frente al objetivo completo', () => {
    const targets = buildTargets();
    const items = [
      makeItem('fruit', { productId: 'product-fruit' }),
      makeItem('vegetable', { productId: 'product-vegetable' }),
      makeItem('protein', { productId: 'product-protein' }),
      makeItem('otros', { productId: 'product-otros' }),
    ];
    const products = [
      makeProduct('product-fruit', { foodGroup: 'FRUTA' }),
      makeProduct('product-vegetable', { foodGroup: 'VERDURA' }),
      makeProduct('product-protein', { foodGroup: 'PROTEINA' }),
      makeProduct('product-otros', { foodGroup: 'OTROS' }),
    ];
    const movements = [
      consume('fruit', 1, '2026-01-06T12:00:00.000Z'),
      consume('vegetable', 21, '2026-01-06T12:00:00.000Z'),
      consume('protein', 8, '2026-01-06T12:00:00.000Z'),
      consume('otros', 1, '2026-01-06T12:00:00.000Z'),
    ];

    const thursday = computeNutritionBalance(
      baseInput({
        now: '2026-01-08T12:00:00.000Z',
        weekStart: null,
        targets,
        items,
        products,
        movements,
      }),
    );
    expect(thursday.inProgress).toBe(true);
    expect(thursday.elapsedDays).toBe(4);
    expect(thursday.groups.every((group) => group.status === 'IN_PROGRESS')).toBe(true);
    expect(groupOf(thursday, 'FRUTA').targetRations).toBe(14);

    const friday = computeNutritionBalance(
      baseInput({
        now: '2026-01-09T00:00:00.000Z',
        weekStart: null,
        targets,
        items,
        products,
        movements,
      }),
    );
    expect(friday.inProgress).toBe(true);
    expect(friday.elapsedDays).toBe(5);
    expect(groupOf(friday, 'FRUTA').status).toBe('LOW');
    expect(groupOf(friday, 'FRUTA').targetRations).toBe(14);
    expect(groupOf(friday, 'VERDURA').status).toBe('BALANCED');
    expect(groupOf(friday, 'PROTEINA').status).toBe('HIGH');
    expect(groupOf(friday, 'OTROS').status).toBe('HIGH');
  });

  it('informa de consumos sin clasificar e inconvertibles sin inventar unidades', () => {
    const targets = buildTargets({
      FRUTA: { serving: { grams: 120, milliliters: null, units: null } },
      OTROS: { serving: { grams: 100, milliliters: null, units: null } },
    });
    const result = computeNutritionBalance(
      baseInput({
        targets,
        items: [
          makeItem('fruit-unit', { productId: 'product-fruit', unit: 'UNIT' }),
          makeItem('unknown-grams', { productId: 'product-unknown', unit: 'G' }),
        ],
        products: [
          makeProduct('product-fruit', { foodGroup: 'FRUTA' }),
          makeProduct('product-unknown'),
        ],
        movements: [
          consume('fruit-unit', 1, '2026-01-06T12:00:00.000Z'),
          consume('unknown-grams', 200, '2026-01-07T12:00:00.000Z'),
        ],
      }),
    );

    expect(groupOf(result, 'FRUTA').rations).toBe(0);
    expect(result.unclassifiedRations).toBe(2);
    expect(result.warnings).toEqual([
      { code: 'UNCLASSIFIED_CONSUMPTIONS', count: 1 },
      { code: 'UNCONVERTIBLE_CONSUMPTIONS', count: 1 },
    ]);
    expect(toNutritionBalanceResponse(result)).toEqual({
      weekStart: '2026-01-05',
      weekEnd: '2026-01-11',
      inProgress: false,
      elapsedDays: 7,
      groups: result.groups,
      unclassifiedRations: 2,
    });
  });
});
