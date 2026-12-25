import {
  FOOD_GROUPS,
  type FoodCatalogEntry,
  type FoodGroup,
} from '@/src/features/catalog/domain/catalog';
import type { InventoryItem, Product } from '@/src/features/inventory/domain/types';
import {
  computeDietSuggestions,
  parseDietSuggestionsResponse,
  toDietSuggestionsResponse,
  type DietSuggestionsInput,
} from '@/src/features/nutrition/domain/dietSuggestions';
import type {
  NutritionBalanceGroup,
  NutritionBalanceStatus,
} from '@/src/features/nutrition/domain/nutritionBalance';
import type {
  NutritionGroupTarget,
  NutritionTargets,
} from '@/src/features/nutrition/domain/nutritionTargets';

const HOUSEHOLD = '11111111-1111-4111-8111-111111111111';
const OTHER_HOUSEHOLD = '22222222-2222-4222-8222-222222222222';

function buildTargets(
  overrides: Partial<Record<FoodGroup, Partial<NutritionGroupTarget>>> = {},
): NutritionTargets {
  const defaults: Record<FoodGroup, { target: number; serving: NutritionGroupTarget['serving'] }> =
    {
      FRUTA: { target: 14, serving: { grams: 120, milliliters: 120, units: 1 } },
      VERDURA: { target: 21, serving: { grams: 150, milliliters: 150, units: 1 } },
      PROTEINA: { target: 7, serving: { grams: 100, milliliters: 100, units: 1 } },
      CEREAL: { target: 14, serving: { grams: 60, milliliters: 60, units: 1 } },
      LEGUMBRE: { target: 4, serving: { grams: 70, milliliters: 70, units: 1 } },
      LACTEO: { target: 7, serving: { grams: 250, milliliters: 250, units: 1 } },
      GRASA: { target: 7, serving: { grams: 15, milliliters: 15, units: 1 } },
      PLATO_PREPARADO: { target: 3, serving: { grams: 300, milliliters: 300, units: 1 } },
      OTROS: { target: 0, serving: { grams: 100, milliliters: 100, units: 1 } },
    };
  const groups: NutritionGroupTarget[] = FOOD_GROUPS.map((group) => ({
    group,
    weeklyTargetRations: overrides[group]?.weeklyTargetRations ?? defaults[group].target,
    serving: overrides[group]?.serving ?? defaults[group].serving,
  }));
  return { version: '1', updatedAt: '2026-01-01T00:00:00.000Z', groups };
}

function balanceGroups(
  rations: Partial<Record<FoodGroup, number>> = {},
  statuses: Partial<Record<FoodGroup, NutritionBalanceStatus>> = {},
): NutritionBalanceGroup[] {
  return FOOD_GROUPS.map((group) => ({
    group,
    rations: rations[group] ?? 0,
    targetRations: group === 'OTROS' ? 0 : 14,
    status: statuses[group] ?? 'BALANCED',
  }));
}

function product(overrides: Partial<Product> = {}): Product {
  return {
    id: 'p1',
    householdId: HOUSEHOLD,
    catalogFoodId: null,
    name: 'Producto',
    barcode: null,
    foodGroup: null,
    defaultUnit: 'UNIT',
    isPriority: false,
    minQuantityMilli: null,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-01-01T10:00:00.000Z',
    deletedAt: null,
    syncStatus: 'SYNCED',
    localRevision: 0,
    rejectedReason: null,
    everSynced: true,
    ...overrides,
  };
}

function item(overrides: Partial<InventoryItem> = {}): InventoryItem {
  return {
    id: 'i1',
    householdId: HOUSEHOLD,
    productId: 'p1',
    kind: 'INGREDIENT',
    quantityMilli: 1000,
    unit: 'UNIT',
    location: 'PANTRY',
    state: 'SEALED',
    purchasedOn: null,
    printedExpiry: null,
    locationSince: '2026-01-01T10:00:00.000Z',
    openedAt: null,
    thawedAt: null,
    expiresOn: null,
    expirySource: null,
    recipeRef: null,
    portions: null,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-01-01T10:00:00.000Z',
    deletedAt: null,
    syncStatus: 'SYNCED',
    localRevision: 0,
    rejectedReason: null,
    everSynced: true,
    ...overrides,
  };
}

function food(
  id: string,
  nameEs: string,
  foodGroup: FoodGroup,
  defaultUnit: FoodCatalogEntry['defaultUnit'],
): FoodCatalogEntry {
  return {
    id,
    nameEs,
    nameEn: `${nameEs} EN`,
    foodGroup,
    defaultUnit,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function suggestionsInput(overrides: Partial<DietSuggestionsInput> = {}): DietSuggestionsInput {
  return {
    householdId: HOUSEHOLD,
    targets: buildTargets(),
    balance: {
      weekStart: '2026-01-05',
      weekEnd: '2026-01-11',
      inProgress: true,
      elapsedDays: 5,
      groups: balanceGroups(
        { FRUTA: 2, VERDURA: 21, LACTEO: 0 },
        { FRUTA: 'LOW', VERDURA: 'BALANCED', LACTEO: 'IN_PROGRESS' },
      ),
      unclassifiedRations: 0,
    },
    activeItems: [
      item({ id: 'i-fruta', productId: 'p-fruta', quantityMilli: 1000 }),
      item({ id: 'i-verdura', productId: 'p-verdura', quantityMilli: 1000 }),
      item({ id: 'i-borrada', productId: 'p-fruta', deletedAt: '2026-01-07T00:00:00.000Z' }),
      item({ id: 'i-ajena', productId: 'p-fruta', householdId: OTHER_HOUSEHOLD }),
    ],
    products: [
      product({ id: 'p-fruta', catalogFoodId: 'food-fruta', name: 'Manzana' }),
      product({ id: 'p-verdura', catalogFoodId: 'food-verdura', name: 'Zanahoria' }),
    ],
    foods: [
      { id: 'food-fruta', foodGroup: 'FRUTA' },
      { id: 'food-verdura', foodGroup: 'VERDURA' },
    ],
    catalogFoods: [
      food('food-verdura', 'Zanahoria', 'VERDURA', 'KG'),
      food('food-platano', 'Plátano', 'FRUTA', 'UNIT'),
      food('food-fruta', 'Manzana', 'FRUTA', 'UNIT'),
      food('food-leche', 'Leche', 'LACTEO', 'L'),
      food('food-azucar', 'Azúcar', 'OTROS', 'G'),
    ],
    ...overrides,
  };
}

describe('sugerencias de compra equilibradas (dominio puro)', () => {
  it('propone déficit semanal y grupos sin stock con cantidad derivada de la configuración', () => {
    const result = computeDietSuggestions(suggestionsInput());

    expect(result).toMatchObject({
      weekStart: '2026-01-05',
      weekEnd: '2026-01-11',
      inProgress: true,
      elapsedDays: 5,
    });
    expect(result.suggestions).toEqual([
      {
        group: 'FRUTA',
        reason: 'LOW',
        foodCatalogId: 'food-fruta',
        nameEs: 'Manzana',
        nameEn: 'Manzana EN',
        quantityMilli: 12000,
        unit: 'UNIT',
      },
      {
        group: 'LACTEO',
        reason: 'NO_STOCK',
        foodCatalogId: 'food-leche',
        nameEs: 'Leche',
        nameEn: 'Leche EN',
        quantityMilli: 250,
        unit: 'L',
      },
    ]);
  });

  it('omite candidatos sin equivalencia para su unidad y no inventa grupos sin candidatos', () => {
    const result = computeDietSuggestions(
      suggestionsInput({
        targets: buildTargets({
          FRUTA: { serving: { grams: null, milliliters: 120, units: null } },
          OTROS: { weeklyTargetRations: 0 },
        }),
        activeItems: [],
        catalogFoods: [
          food('food-manzana', 'Manzana', 'FRUTA', 'KG'),
          food('food-platano', 'Plátano', 'FRUTA', 'UNIT'),
          food('food-azucar', 'Azúcar', 'OTROS', 'G'),
        ],
      }),
    );

    // Ningún candidato de FRUTA tiene equivalencia para KG ni UNIT; OTROS tiene objetivo 0.
    expect(result.suggestions).toEqual([]);
  });

  it('no sugiere nada cuando los grupos están equilibrados y con stock', () => {
    const result = computeDietSuggestions(
      suggestionsInput({
        balance: {
          weekStart: '2026-01-05',
          weekEnd: '2026-01-11',
          inProgress: false,
          elapsedDays: 7,
          groups: balanceGroups(
            { FRUTA: 14, VERDURA: 21 },
            { FRUTA: 'BALANCED', VERDURA: 'BALANCED' },
          ),
          unclassifiedRations: 0,
        },
        catalogFoods: [
          food('food-fruta', 'Manzana', 'FRUTA', 'UNIT'),
          food('food-verdura', 'Zanahoria', 'VERDURA', 'KG'),
        ],
      }),
    );

    expect(result.suggestions).toEqual([]);
  });

  it('replica el contrato del endpoint y lo valida al parsear', () => {
    const result = computeDietSuggestions(suggestionsInput());
    const response = toDietSuggestionsResponse(result);

    expect(response.suggestions[0]).toMatchObject({ quantity: 12, unit: 'UNIT' });
    expect(response.suggestions[1]).toMatchObject({ quantity: 0.25, unit: 'L' });
    expect(parseDietSuggestionsResponse(JSON.parse(JSON.stringify(response)))).toEqual(result);

    expect(() => parseDietSuggestionsResponse(null)).toThrow();
    expect(() => parseDietSuggestionsResponse({ ...response, elapsedDays: 9 })).toThrow();
    expect(() =>
      parseDietSuggestionsResponse({
        ...response,
        suggestions: [{ ...response.suggestions[0], quantity: 0 }],
      }),
    ).toThrow();
    expect(() =>
      parseDietSuggestionsResponse({
        ...response,
        suggestions: [{ ...response.suggestions[0], reason: 'UNKNOWN' }],
      }),
    ).toThrow();
    expect(() =>
      parseDietSuggestionsResponse({
        ...response,
        suggestions: [{ ...response.suggestions[0], group: 'DULCES' }],
      }),
    ).toThrow();
  });
});
