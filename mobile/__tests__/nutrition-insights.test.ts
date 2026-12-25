import { FOOD_GROUPS, type FoodGroup } from '@/src/features/catalog/domain/catalog';
import type {
  NutritionBalanceGroup,
  NutritionBalanceStatus,
} from '@/src/features/nutrition/domain/nutritionBalance';
import {
  formatNutritionDay,
  formatNutritionWeekRange,
  formatRations,
} from '@/src/features/nutrition/domain/nutritionFormat';
import {
  computeConsumptionDetail,
  filterConsumedFoodEntries,
  type NutritionHistoryInput,
  type NutritionHistoryItem,
  type NutritionHistoryMovement,
  type NutritionHistoryProduct,
} from '@/src/features/nutrition/domain/nutritionHistory';
import { computePantryWarnings } from '@/src/features/nutrition/domain/nutritionWarnings';

const HOUSEHOLD = '11111111-1111-4111-8111-111111111111';
const OTHER_HOUSEHOLD = '22222222-2222-4222-8222-222222222222';
const TZ = 'Europe/Madrid';

const FOODS = [
  { id: 'food-fruta', foodGroup: 'FRUTA' as FoodGroup },
  { id: 'food-verdura', foodGroup: 'VERDURA' as FoodGroup },
];

const PRODUCTS: NutritionHistoryProduct[] = [
  {
    id: 'p-manzana',
    householdId: HOUSEHOLD,
    catalogFoodId: 'food-fruta',
    foodGroup: 'OTROS',
    name: 'Manzana',
  },
  {
    id: 'p-pan',
    householdId: HOUSEHOLD,
    catalogFoodId: null,
    foodGroup: null,
    name: 'Pan sin grupo',
  },
  {
    id: 'p-ajeno',
    householdId: OTHER_HOUSEHOLD,
    catalogFoodId: 'food-fruta',
    foodGroup: 'FRUTA',
    name: 'Ajeno',
  },
];

const ITEMS: NutritionHistoryItem[] = [
  {
    id: 'i-manzana',
    householdId: HOUSEHOLD,
    productId: 'p-manzana',
    kind: 'INGREDIENT',
    unit: 'UNIT',
    recipeRef: null,
  },
  {
    id: 'i-lentejas',
    householdId: HOUSEHOLD,
    productId: null,
    kind: 'PREPARED_DISH',
    unit: 'G',
    recipeRef: 'Lentejas',
  },
  {
    id: 'i-plato-anonimo',
    householdId: HOUSEHOLD,
    productId: null,
    kind: 'PREPARED_DISH',
    unit: 'UNIT',
    recipeRef: '   ',
  },
  {
    id: 'i-pan',
    householdId: HOUSEHOLD,
    productId: 'p-pan',
    kind: 'INGREDIENT',
    unit: 'UNIT',
    recipeRef: null,
  },
  {
    id: 'i-ajeno',
    householdId: OTHER_HOUSEHOLD,
    productId: 'p-ajeno',
    kind: 'INGREDIENT',
    unit: 'UNIT',
    recipeRef: null,
  },
];

let movementCounter = 0;

function movement(
  itemId: string,
  type: NutritionHistoryMovement['type'],
  quantity: number | null,
  createdAt: string,
  householdId = HOUSEHOLD,
): NutritionHistoryMovement {
  movementCounter += 1;
  return {
    id: `m-${String(movementCounter).padStart(4, '0')}`,
    householdId,
    itemId,
    type,
    quantityDeltaMilli: quantity === null ? null : Math.round(quantity * 1000),
    createdAt,
  };
}

function historyInput(overrides: Partial<NutritionHistoryInput> = {}): NutritionHistoryInput {
  return {
    householdId: HOUSEHOLD,
    timeZone: TZ,
    today: '2026-01-12',
    weekStart: '2026-01-05',
    movements: [],
    items: ITEMS,
    products: PRODUCTS,
    foods: FOODS,
    ...overrides,
  };
}

function smallProduct(
  id: string,
  foodGroup: FoodGroup | null,
  catalogFoodId: string | null = null,
): NutritionHistoryProduct {
  return {
    id,
    householdId: HOUSEHOLD,
    catalogFoodId,
    foodGroup,
    name: `Producto ${id}`,
  };
}

describe('detalle local de alimentos consumidos', () => {
  beforeEach(() => {
    movementCounter = 0;
  });

  it('agrupa consumos CONSUME por alimento, día local y semana natural', () => {
    const detail = computeConsumptionDetail(
      historyInput({
        movements: [
          movement('i-manzana', 'CONSUME', -1, '2025-12-20T10:00:00.000Z'),
          movement('i-manzana', 'CONSUME', -2, '2026-01-06T10:00:00.000Z'),
          movement('i-manzana', 'CONSUME', -1, '2026-01-08T10:00:00.000Z'),
          movement('i-lentejas', 'CONSUME', -100, '2026-01-03T10:00:00.000Z'),
          movement('i-lentejas', 'CONSUME', -150, '2026-01-07T10:00:00.000Z'),
          movement('i-plato-anonimo', 'CONSUME', -1, '2026-01-07T12:00:00.000Z'),
          // Zona horaria del hogar: 22:30Z es 23:30 local del día anterior; 23:30Z es 00:30 local del día siguiente.
          movement('i-pan', 'CONSUME', -1, '2026-01-04T22:30:00.000Z'),
          movement('i-pan', 'CONSUME', -1, '2026-01-04T23:30:00.000Z'),
          movement('i-pan', 'CONSUME', -1, '2026-01-11T23:30:00.000Z'),
          // No cuentan: descartes, otro hogar, lote inexistente, cantidad cero o posterior a la semana.
          movement('i-manzana', 'DISCARD', -5, '2026-01-06T12:00:00.000Z'),
          movement('i-ajeno', 'CONSUME', -2, '2026-01-06T12:00:00.000Z'),
          movement('i-ajeno', 'CONSUME', -2, '2026-01-06T12:00:00.000Z', OTHER_HOUSEHOLD),
          movement('i-inexistente', 'CONSUME', -1, '2026-01-06T12:00:00.000Z'),
          movement('i-manzana', 'CONSUME', 0, '2026-01-06T12:00:00.000Z'),
          movement('i-manzana', 'CONSUME', -3, '2026-01-12T10:00:00.000Z'),
        ],
      }),
    );

    expect(detail.weekStart).toBe('2026-01-05');
    expect(detail.weekEnd).toBe('2026-01-11');
    expect(detail.entries.map((entry) => entry.name)).toEqual([
      null,
      'Lentejas',
      'Manzana',
      'Pan sin grupo',
    ]);

    const manzana = detail.entries.find((entry) => entry.key === 'product:p-manzana');
    expect(manzana).toMatchObject({
      name: 'Manzana',
      kind: 'INGREDIENT',
      group: 'FRUTA',
      consumedOnDays: ['2026-01-06', '2026-01-08'],
      firstConsumedOn: '2026-01-06',
      lastConsumedOn: '2026-01-08',
      previousConsumedOn: '2025-12-20',
      daysSincePrevious: 17,
    });
    expect(manzana?.events.map((event) => event.quantityMilli)).toEqual([2000, 1000]);

    const lentejas = detail.entries.find((entry) => entry.key === 'dish:lentejas');
    expect(lentejas).toMatchObject({
      name: 'Lentejas',
      kind: 'PREPARED_DISH',
      group: 'PLATO_PREPARADO',
      previousConsumedOn: '2026-01-03',
      daysSincePrevious: 4,
    });
    expect(lentejas?.events).toHaveLength(1);
    expect(lentejas?.events[0]).toMatchObject({ quantityMilli: 150000, unit: 'G' });

    const anonimo = detail.entries.find((entry) => entry.key === 'item:i-plato-anonimo');
    expect(anonimo).toMatchObject({
      name: null,
      kind: 'PREPARED_DISH',
      group: 'PLATO_PREPARADO',
      previousConsumedOn: null,
      daysSincePrevious: null,
    });

    const pan = detail.entries.find((entry) => entry.key === 'product:p-pan');
    expect(pan).toMatchObject({
      group: null,
      consumedOnDays: ['2026-01-05'],
      previousConsumedOn: '2026-01-04',
      daysSincePrevious: 1,
    });
    expect(pan?.events).toHaveLength(1);
  });

  it('devuelve vacío sin consumos en la semana y filtra por nombre normalizado', () => {
    const empty = computeConsumptionDetail(historyInput());
    expect(empty.entries).toEqual([]);

    const detail = computeConsumptionDetail(
      historyInput({
        movements: [
          movement('i-lentejas', 'CONSUME', -100, '2026-01-07T10:00:00.000Z'),
          movement('i-pan', 'CONSUME', -1, '2026-01-08T10:00:00.000Z'),
        ],
      }),
    );

    expect(filterConsumedFoodEntries(detail.entries, '')).toHaveLength(2);
    expect(filterConsumedFoodEntries(detail.entries, '  LENTEJAS ')).toHaveLength(1);
    expect(filterConsumedFoodEntries(detail.entries, 'lentejas')[0].name).toBe('Lentejas');
    expect(filterConsumedFoodEntries(detail.entries, 'PAN')).toHaveLength(1);
    expect(filterConsumedFoodEntries(detail.entries, 'inexistente')).toEqual([]);
  });

  it('resuelve el grupo por catálogo antes que el de respaldo del producto', () => {
    const detail = computeConsumptionDetail(
      historyInput({
        products: [smallProduct('p-catalogo', 'PROTEINA', 'food-fruta')],
        items: [
          {
            id: 'i-catalogo',
            householdId: HOUSEHOLD,
            productId: 'p-catalogo',
            kind: 'INGREDIENT',
            unit: 'G',
            recipeRef: null,
          },
        ],
        movements: [movement('i-catalogo', 'CONSUME', -100, '2026-01-06T10:00:00.000Z')],
      }),
    );

    expect(detail.entries[0]).toMatchObject({ name: 'Producto p-catalogo', group: 'FRUTA' });
  });
});

function balanceGroups(
  overrides: Partial<Record<FoodGroup, NutritionBalanceStatus>> = {},
): NutritionBalanceGroup[] {
  return FOOD_GROUPS.map((group) => ({
    group,
    rations: 0,
    targetRations: group === 'OTROS' ? 0 : 14,
    status: overrides[group] ?? 'BALANCED',
  }));
}

function stockItem(
  id: string,
  productId: string | null,
  overrides: Partial<{
    householdId: string;
    kind: 'INGREDIENT' | 'PREPARED_DISH';
    quantityMilli: number;
    deletedAt: string | null;
  }> = {},
) {
  return {
    id,
    householdId: HOUSEHOLD,
    productId,
    kind: 'INGREDIENT' as const,
    quantityMilli: 1000,
    deletedAt: null,
    ...overrides,
  };
}

describe('avisos de equilibrio con la despensa local', () => {
  const products = [
    smallProduct('p-fruta', 'FRUTA'),
    smallProduct('p-verdura', null, 'food-verdura'),
    smallProduct('p-proteina', 'PROTEINA'),
  ];

  it('avisa si falta fruta o verdura fresca según el stock activo', () => {
    const none = computePantryWarnings({
      householdId: HOUSEHOLD,
      groups: balanceGroups(),
      activeItems: [
        stockItem('i-proteina', 'p-proteina'),
        stockItem('i-fruta-borrada', 'p-fruta', { deletedAt: '2026-01-02T00:00:00Z' }),
        stockItem('i-fruta-vacia', 'p-fruta', { quantityMilli: 0 }),
        stockItem('i-ajena', 'p-fruta', { householdId: OTHER_HOUSEHOLD }),
      ],
      products,
      foods: FOODS,
    });
    expect(none).toEqual([{ code: 'NO_FRESH_PRODUCE', groups: ['FRUTA', 'VERDURA'] }]);

    const onlyFruit = computePantryWarnings({
      householdId: HOUSEHOLD,
      groups: balanceGroups(),
      activeItems: [stockItem('i-fruta', 'p-fruta')],
      products,
      foods: FOODS,
    });
    expect(onlyFruit).toEqual([{ code: 'NO_STOCK_GROUP', groups: ['VERDURA'] }]);

    const onlyVegetable = computePantryWarnings({
      householdId: HOUSEHOLD,
      groups: balanceGroups(),
      activeItems: [stockItem('i-verdura', 'p-verdura')],
      products,
      foods: FOODS,
    });
    expect(onlyVegetable).toEqual([{ code: 'NO_STOCK_GROUP', groups: ['FRUTA'] }]);

    const both = computePantryWarnings({
      householdId: HOUSEHOLD,
      groups: balanceGroups(),
      activeItems: [stockItem('i-fruta', 'p-fruta'), stockItem('i-verdura', 'p-verdura')],
      products,
      foods: FOODS,
    });
    expect(both).toEqual([]);
  });

  it('usa el catálogo antes que el respaldo y los platos preparados no cuentan como verdura', () => {
    const warning = computePantryWarnings({
      householdId: HOUSEHOLD,
      groups: balanceGroups(),
      activeItems: [
        // El producto dice PROTEINA pero su alimento del catálogo es VERDURA.
        stockItem('i-verdura', 'p-verdura'),
        stockItem('i-plato', null, { kind: 'PREPARED_DISH' }),
      ],
      products: [
        smallProduct('p-verdura', 'PROTEINA', 'food-verdura'),
        smallProduct('p-proteina', 'PROTEINA'),
      ],
      foods: FOODS,
    });
    expect(warning).toEqual([{ code: 'NO_STOCK_GROUP', groups: ['FRUTA'] }]);
  });

  it('no avisa de consumo bajo de lunes a jueves (IN_PROGRESS) y sí desde el viernes', () => {
    const stock = [stockItem('i-fruta', 'p-fruta'), stockItem('i-verdura', 'p-verdura')];
    const thursday = computePantryWarnings({
      householdId: HOUSEHOLD,
      groups: balanceGroups({ FRUTA: 'IN_PROGRESS', VERDURA: 'IN_PROGRESS' }),
      activeItems: stock,
      products,
      foods: FOODS,
    });
    expect(thursday).toEqual([]);

    const friday = computePantryWarnings({
      householdId: HOUSEHOLD,
      groups: balanceGroups({ FRUTA: 'LOW', VERDURA: 'LOW', PROTEINA: 'HIGH' }),
      activeItems: stock,
      products,
      foods: FOODS,
    });
    expect(friday).toEqual([{ code: 'LOW_WEEKLY_GROUPS', groups: ['FRUTA', 'VERDURA'] }]);
  });
});

describe('formato de raciones y fechas civiles', () => {
  it('formatea raciones compactas y fechas localizadas', () => {
    expect(formatRations(1.667)).toBe('1.667');
    expect(formatRations(2)).toBe('2');
    expect(formatRations(0.5)).toBe('0.5');
    expect(formatRations(0)).toBe('0');
    expect(formatRations(-1)).toBe('0');

    expect(formatNutritionWeekRange('2026-01-05', '2026-01-11', 'es')).toContain('5');
    expect(formatNutritionWeekRange('2026-01-05', '2026-01-11', 'es')).toContain('11');
    expect(formatNutritionWeekRange('2026-01-05', '2026-01-11', 'en')).toContain('11');
    expect(formatNutritionDay('2026-01-05', 'es')).toContain('5');
    expect(formatNutritionDay('2026-01-05', 'en')).toContain('5');
  });
});
