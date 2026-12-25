import { fireEvent, waitFor } from '@testing-library/react-native';

import {
  FOOD_GROUPS,
  type FoodCatalogEntry,
  type FoodGroup,
} from '@/src/features/catalog/domain/catalog';
import type { Household } from '@/src/features/household/domain/household';
import type {
  InventoryItem,
  InventoryMovement,
  Product,
} from '@/src/features/inventory/domain/types';
import { useSyncRuntimeStore } from '@/src/features/inventory/data/sync/syncStateStore';
import type { NutritionLocalSnapshot } from '@/src/features/nutrition/domain/nutritionLocalRepository';
import type {
  NutritionGroupTarget,
  NutritionServing,
  NutritionTargets,
} from '@/src/features/nutrition/domain/nutritionTargets';
import { NutritionScreen } from '@/src/features/nutrition/ui/NutritionScreen';
import { MemoryInventoryStore } from '../test-utils/memoryInventoryStore';
import { renderWithProviders } from '../test-utils/render';

function textOf(node: { props: Record<string, unknown> }): string {
  const children = node.props.children;
  return Array.isArray(children) ? children.join('') : String(children ?? '');
}

const HOUSEHOLD: Household = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Casa',
  currency: 'EUR',
  timezone: 'Europe/Madrid',
  role: 'ADMIN',
  createdAt: '2026-01-01T10:00:00Z',
  updatedAt: '2026-01-01T10:00:00Z',
};

const mockPush = jest.fn();
jest.mock('expo-router', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    useRouter: () => ({ push: mockPush, replace: jest.fn(), back: jest.fn() }),
    useFocusEffect: (callback: () => void) => {
      React.useEffect(callback, [callback]);
    },
    Redirect: ({ href }: { href: string }) =>
      React.createElement(Text, { testID: 'redirect' }, href),
  };
});

const mockListCachedHouseholds = jest.fn(() => [HOUSEHOLD]);
jest.mock('@/src/features/household/data/householdRepository', () => ({
  listCachedHouseholds: () => mockListCachedHouseholds(),
}));

let mockSessionState: Record<string, unknown> = { activeHouseholdId: HOUSEHOLD.id };
jest.mock('@/src/features/auth/data/sessionStore', () => ({
  useSessionStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector(mockSessionState),
}));

let mockOnline = true;
jest.mock('@/src/core/network/useIsOnline', () => ({
  useIsOnline: () => mockOnline,
}));

function buildTargets(): NutritionTargets {
  const config: Record<FoodGroup, { target: number; serving: Partial<NutritionServing> }> = {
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
    weeklyTargetRations: config[group].target,
    serving: {
      grams: config[group].serving.grams ?? null,
      milliliters: config[group].serving.milliliters ?? null,
      units: config[group].serving.units ?? null,
    },
  }));
  return { version: '1', updatedAt: '2026-01-01T00:00:00.000Z', groups };
}

function product(overrides: Partial<Product> = {}): Product {
  return {
    id: 'p1',
    householdId: HOUSEHOLD.id,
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
    householdId: HOUSEHOLD.id,
    productId: null,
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

function movement(overrides: Partial<InventoryMovement> = {}): InventoryMovement {
  return {
    id: 'm1',
    householdId: HOUSEHOLD.id,
    itemId: 'i1',
    userId: null,
    type: 'CONSUME',
    quantityDeltaMilli: -1000,
    fromLocation: null,
    toLocation: null,
    reason: null,
    createdAt: '2026-01-06T10:00:00.000Z',
    syncStatus: 'SYNCED',
    rejectedReason: null,
    ...overrides,
  };
}

function buildSnapshot(): NutritionLocalSnapshot {
  return {
    products: [
      product({
        id: 'p-manzana',
        name: 'Manzana',
        catalogFoodId: 'food-fruta',
        foodGroup: 'OTROS',
      }),
      product({
        id: 'p-verdura',
        name: 'Zanahoria',
        catalogFoodId: 'food-verdura',
      }),
      product({ id: 'p-raro', name: 'Sopa casera', defaultUnit: 'G' }),
    ],
    items: [
      item({ id: 'i-stock-fruta', productId: 'p-manzana', quantityMilli: 1000 }),
      item({ id: 'i-stock-verdura', productId: 'p-verdura', quantityMilli: 1000 }),
      item({
        id: 'i-manzana',
        productId: 'p-manzana',
        quantityMilli: 0,
        deletedAt: '2026-01-06T10:01:00.000Z',
      }),
      item({
        id: 'i-lentejas',
        kind: 'PREPARED_DISH',
        unit: 'G',
        portions: 2,
        recipeRef: 'Lentejas',
        quantityMilli: 0,
        deletedAt: '2026-01-07T10:01:00.000Z',
      }),
      item({
        id: 'i-raro',
        productId: 'p-raro',
        unit: 'G',
        quantityMilli: 0,
        deletedAt: '2026-01-08T10:01:00.000Z',
      }),
    ],
    movements: [
      movement({
        id: 'm-previo',
        itemId: 'i-manzana',
        quantityDeltaMilli: -1000,
        createdAt: '2025-12-20T10:00:00.000Z',
      }),
      movement({
        id: 'm-fruta',
        itemId: 'i-manzana',
        quantityDeltaMilli: -2000,
        createdAt: '2026-01-06T10:00:00.000Z',
      }),
      movement({
        id: 'm-plato',
        itemId: 'i-lentejas',
        quantityDeltaMilli: -600000,
        createdAt: '2026-01-07T10:00:00.000Z',
      }),
      movement({
        id: 'm-raro',
        itemId: 'i-raro',
        quantityDeltaMilli: -100000,
        createdAt: '2026-01-08T10:00:00.000Z',
      }),
      movement({
        id: 'm-descarte',
        itemId: 'i-manzana',
        type: 'DISCARD',
        quantityDeltaMilli: -1000,
        reason: 'Caducado',
        createdAt: '2026-01-07T12:00:00.000Z',
      }),
    ],
    foods: [
      { id: 'food-fruta', foodGroup: 'FRUTA' },
      { id: 'food-verdura', foodGroup: 'VERDURA' },
    ],
    catalogFoods: [
      {
        id: 'food-fruta',
        nameEs: 'Manzana',
        nameEn: 'Apple',
        foodGroup: 'FRUTA',
        defaultUnit: 'UNIT',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'food-verdura',
        nameEs: 'Zanahoria',
        nameEn: 'Carrot',
        foodGroup: 'VERDURA',
        defaultUnit: 'KG',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ] satisfies FoodCatalogEntry[],
    shoppingItems: [],
  };
}

let mockNow = '2026-01-09T10:00:00.000Z';
let mockSnapshot = buildSnapshot();
const mockLoadSnapshot = jest.fn((_householdId: string) => mockSnapshot);
let mockTargets: NutritionTargets | null = buildTargets();
const mockSync = jest.fn<
  Promise<{ status: 'synced' | 'offline'; targets: NutritionTargets | null }>,
  []
>(async () => ({
  status: mockTargets ? 'synced' : 'offline',
  targets: mockTargets,
}));
const mockUnsubscribe = jest.fn();
const mockTargetsService = {
  getCached: () => mockTargets,
  sync: () => mockSync(),
  subscribe: (_listener: () => void) => mockUnsubscribe,
};
const mockLocalRepository = {
  loadSnapshot: (householdId: string) => mockLoadSnapshot(householdId),
};
const mockStore = new MemoryInventoryStore();
let mockIdCounter = 0;
const mockInventoryContext = {
  now: () => mockNow,
  newId: () => `suggestion-${++mockIdCounter}`,
};

jest.mock('@/src/services', () => ({
  getAppDatabase: () => ({}),
  getNutritionTargetsService: () => mockTargetsService,
  getNutritionLocalRepository: () => mockLocalRepository,
  getInventoryStore: () => mockStore,
  get inventoryContext() {
    return mockInventoryContext;
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockOnline = true;
  mockNow = '2026-01-09T10:00:00.000Z';
  mockIdCounter = 0;
  mockTargets = buildTargets();
  mockSnapshot = buildSnapshot();
  mockLoadSnapshot.mockImplementation(() => mockSnapshot);
  mockStore.clear();
  mockStore.addHousehold(HOUSEHOLD.id);
  mockSync.mockImplementation(async () => ({
    status: mockTargets ? 'synced' : 'offline',
    targets: mockTargets,
  }));
  mockSessionState = { activeHouseholdId: HOUSEHOLD.id };
  mockListCachedHouseholds.mockReturnValue([HOUSEHOLD]);
  useSyncRuntimeStore.getState().reset();
});

describe('NutritionScreen: panel semanal y detalle local', () => {
  it('muestra grupos, estados textuales, SIN_CLASIFICAR, avisos y detalle buscable', async () => {
    const { getByTestId, getByText, queryByTestId, queryByText } = await renderWithProviders(
      <NutritionScreen />,
    );

    expect(getByText('Dieta equilibrada')).toBeTruthy();
    expect(getByTestId('nav-nutrition').props.accessibilityState).toEqual({
      selected: true,
      disabled: false,
    });
    expect(getByTestId('nav-inventory').props.accessibilityState.selected).toBe(false);

    expect(getByTestId('nutrition-week-badge-text').props.children).toBe('En curso');
    expect(textOf(getByTestId('nutrition-week-elapsed'))).toBe('Día 5 de 7');
    expect(queryByTestId('nutrition-in-progress-notice')).toBeNull();

    expect(getByTestId('nutrition-group-rations-FRUTA').props.children).toBe('2 / 14 raciones');
    expect(getByTestId('nutrition-group-status-text-FRUTA').props.children).toBe('Bajo');
    expect(getByTestId('nutrition-group-bar-FRUTA').props.accessibilityValue).toEqual({
      min: 0,
      max: 14,
      now: 2,
      text: '2 / 14 raciones',
    });
    expect(getByTestId('nutrition-group-rations-PLATO_PREPARADO').props.children).toBe(
      '2 / 3 raciones',
    );
    expect(getByTestId('nutrition-group-status-text-PLATO_PREPARADO').props.children).toBe('Bajo');
    expect(getByTestId('nutrition-group-rations-OTROS').props.children).toBe(
      '0 raciones · sin objetivo semanal',
    );
    expect(queryByTestId('nutrition-group-bar-OTROS')).toBeNull();

    expect(textOf(getByTestId('nutrition-unclassified'))).toContain(
      'Sin clasificar (SIN_CLASIFICAR): 1',
    );
    expect(getByTestId('nutrition-unclassified-hint')).toBeTruthy();
    expect(getByTestId('nutrition-estimate-notice')).toBeTruthy();

    expect(getByTestId('nutrition-warning-LOW_WEEKLY_GROUPS')).toBeTruthy();
    expect(getByText(/Vas por debajo del objetivo semanal en:/)).toBeTruthy();
    expect(queryByTestId('nutrition-warning-NO_FRESH_PRODUCE')).toBeNull();

    expect(getByTestId('nutrition-detail-title')).toBeTruthy();
    expect(getByTestId('nutrition-food-name-product:p-manzana').props.children).toBe('Manzana');
    expect(getByTestId('nutrition-food-name-dish:lentejas').props.children).toBe('Lentejas');
    expect(getByTestId('nutrition-suggestion-FRUTA')).toBeTruthy();
    expect(getByTestId('nutrition-suggestion-food-FRUTA').props.children).toBe('Manzana');
    expect(getByTestId('nutrition-suggestion-amount-FRUTA').props.children).toBe(
      '12 ud de Manzana',
    );
    expect(getByTestId('nutrition-suggestion-reason-FRUTA').props.children).toBe(
      'Bajo el objetivo semanal de Fruta',
    );
    expect(getByTestId('nutrition-suggestion-food-VERDURA').props.children).toBe('Zanahoria');
    expect(getByTestId('nutrition-suggestion-amount-VERDURA').props.children).toBe(
      '3.15 kg de Zanahoria',
    );
    expect(getByTestId('nutrition-previous-product:p-manzana').props.children).toBe(
      'Antes de esta semana se comió hace 17 días (sáb, 20 dic).',
    );
    expect(getByTestId('nutrition-previous-dish:lentejas').props.children).toBe(
      'No hay consumos anteriores en el registro local.',
    );

    await fireEvent.changeText(getByTestId('nutrition-food-search'), 'lente');
    expect(queryByTestId('nutrition-food-name-product:p-manzana')).toBeNull();
    expect(getByTestId('nutrition-food-name-dish:lentejas').props.children).toBe('Lentejas');

    await fireEvent.changeText(getByTestId('nutrition-food-search'), 'inexistente');
    expect(getByTestId('nutrition-detail-empty')).toBeTruthy();

    await fireEvent.press(getByTestId('nav-settings'));
    expect(mockPush).toHaveBeenCalledWith('/settings');
    await fireEvent.press(getByTestId('nav-nutrition'));
    expect(mockPush).toHaveBeenCalledWith('/nutrition');
  });

  it('muestra estado vacío y no evalúa déficit de lunes a jueves', async () => {
    mockNow = '2026-01-08T10:00:00.000Z';
    mockSnapshot = { ...buildSnapshot(), movements: [] };

    const { getByTestId, queryByTestId, queryByText } = await renderWithProviders(
      <NutritionScreen />,
    );

    expect(getByTestId('nutrition-in-progress-notice')).toBeTruthy();
    expect(getByTestId('nutrition-week-badge-text').props.children).toBe('En curso');
    expect(textOf(getByTestId('nutrition-week-elapsed'))).toBe('Día 4 de 7');
    expect(getByTestId('nutrition-empty')).toBeTruthy();
    expect(queryByTestId('nutrition-group-FRUTA')).toBeNull();
    expect(queryByTestId('nutrition-warning-LOW_WEEKLY_GROUPS')).toBeNull();
    expect(getByTestId('nutrition-pantry-ok')).toBeTruthy();
    expect(getByTestId('nutrition-estimate-notice')).toBeTruthy();
    expect(queryByText('Bajo')).toBeNull();
  });

  it('de lunes a jueves marca los grupos en curso sin aviso de déficit', async () => {
    mockNow = '2026-01-08T10:00:00.000Z';
    const thursday = await renderWithProviders(<NutritionScreen />);

    expect(thursday.getByTestId('nutrition-group-status-text-FRUTA').props.children).toBe(
      'En curso',
    );
    expect(thursday.getByTestId('nutrition-group-status-text-PLATO_PREPARADO').props.children).toBe(
      'En curso',
    );
    expect(thursday.queryByTestId('nutrition-warning-LOW_WEEKLY_GROUPS')).toBeNull();
    expect(thursday.getByTestId('nutrition-in-progress-notice')).toBeTruthy();
  });

  it('avisa cuando no hay fruta ni verdura fresca activa en la despensa', async () => {
    mockSnapshot = {
      ...buildSnapshot(),
      items: buildSnapshot().items.filter(
        (entry) => entry.id !== 'i-stock-fruta' && entry.id !== 'i-stock-verdura',
      ),
    };
    const { getByTestId, getByText } = await renderWithProviders(<NutritionScreen />);

    expect(getByTestId('nutrition-warning-NO_FRESH_PRODUCE')).toBeTruthy();
    expect(getByText('No tienes fruta ni verdura fresca en casa.')).toBeTruthy();
  });

  it('navega el calendario hasta cuatro semanas atrás y vuelve a la semana actual', async () => {
    const { getByTestId } = await renderWithProviders(<NutritionScreen />);
    const rangeAtStart = textOf(getByTestId('nutrition-week-range'));

    for (let index = 0; index < 4; index += 1) {
      await fireEvent.press(getByTestId('nutrition-prev-week'));
    }
    const oldestRange = textOf(getByTestId('nutrition-week-range'));
    expect(oldestRange).not.toBe(rangeAtStart);
    expect(getByTestId('nutrition-week-badge-text').props.children).toBe('Completa');
    expect(textOf(getByTestId('nutrition-week-elapsed'))).toBe('Día 7 de 7');

    await fireEvent.press(getByTestId('nutrition-prev-week'));
    expect(textOf(getByTestId('nutrition-week-range'))).toBe(oldestRange);

    for (let index = 0; index < 4; index += 1) {
      await fireEvent.press(getByTestId('nutrition-next-week'));
    }
    expect(textOf(getByTestId('nutrition-week-range'))).toBe(rangeAtStart);
    expect(getByTestId('nutrition-week-badge-text').props.children).toBe('En curso');
  });
});

describe('NutritionScreen: configuración, red y errores', () => {
  it('sin red usa la configuración cacheada y muestra el aviso offline', async () => {
    mockOnline = false;
    const { getByTestId } = await renderWithProviders(<NutritionScreen />);

    expect(getByTestId('nutrition-offline-notice')).toBeTruthy();
    expect(getByTestId('nutrition-week-card')).toBeTruthy();
    expect(mockSync).not.toHaveBeenCalled();
  });

  it('sin red y sin caché muestra un estado vacío controlado con reintento', async () => {
    mockOnline = false;
    mockTargets = null;
    const { getByTestId } = await renderWithProviders(<NutritionScreen />);

    await waitFor(() => expect(getByTestId('nutrition-no-targets')).toBeTruthy());
    expect(getByTestId('nutrition-offline-notice')).toBeTruthy();
    expect(getByTestId('nutrition-no-targets')).toBeTruthy();

    await fireEvent.press(getByTestId('nutrition-retry'));
    await waitFor(() => expect(mockSync).toHaveBeenCalledTimes(2));
  });

  it('muestra error de configuración y permite reintentar hasta cargarla', async () => {
    mockTargets = null;
    const targets = buildTargets();
    mockSync
      .mockRejectedValueOnce(new Error('sin red'))
      .mockResolvedValueOnce({ status: 'synced', targets });

    const { getByTestId, getByText } = await renderWithProviders(<NutritionScreen />);

    await waitFor(() => expect(getByTestId('nutrition-targets-error')).toBeTruthy());
    expect(getByText(/No se pudieron cargar los objetivos nutricionales/)).toBeTruthy();

    await fireEvent.press(getByTestId('nutrition-retry'));
    await waitFor(() => expect(getByTestId('nutrition-week-card')).toBeTruthy());
  });

  it('muestra error de lectura local y permite reintentar sin red', async () => {
    mockLoadSnapshot.mockImplementation(() => {
      throw new Error('sqlite caída');
    });

    const { getByTestId, getByText } = await renderWithProviders(<NutritionScreen />);

    expect(getByTestId('nutrition-data-error')).toBeTruthy();
    expect(getByText(/No se pudieron leer los datos locales/)).toBeTruthy();

    mockLoadSnapshot.mockImplementation(() => mockSnapshot);
    await fireEvent.press(getByTestId('nutrition-data-retry'));
    await waitFor(() => expect(getByTestId('nutrition-week-card')).toBeTruthy());
  });

  it('redirige a hogares si no hay hogar activo', async () => {
    mockSessionState = { activeHouseholdId: null };
    const { getByTestId } = await renderWithProviders(<NutritionScreen />);
    expect(getByTestId('redirect').props.children).toBe('/households');
  });
});

describe('NutritionScreen: sugerencias de compra', () => {
  it('añade una sugerencia a la lista local con source DIET_SUGGESTION y evita duplicados', async () => {
    mockLoadSnapshot.mockImplementation(() => ({
      ...mockSnapshot,
      shoppingItems: mockStore.listShoppingItems(HOUSEHOLD.id),
    }));

    const { getByTestId, getByText } = await renderWithProviders(<NutritionScreen />);

    expect(getByTestId('nutrition-suggestion-FRUTA')).toBeTruthy();
    expect(getByTestId('nutrition-suggestion-add-FRUTA')).toBeTruthy();

    await fireEvent.press(getByTestId('nutrition-suggestion-add-FRUTA'));

    const items = mockStore.listShoppingItems(HOUSEHOLD.id);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      productId: null,
      name: 'Manzana',
      quantityMilli: 12000,
      unit: 'UNIT',
      source: 'DIET_SUGGESTION',
      status: 'PENDING',
    });
    expect(getByTestId('nutrition-suggestion-feedback')).toBeTruthy();
    expect(getByText('Sugerencia añadida a la lista de la compra.')).toBeTruthy();
    expect(getByText('Ya en la lista')).toBeTruthy();
    expect(getByTestId('nutrition-suggestion-pending-FRUTA')).toBeTruthy();

    await fireEvent.press(getByTestId('nutrition-suggestion-add-FRUTA'));
    expect(mockStore.listShoppingItems(HOUSEHOLD.id)).toHaveLength(1);
  });

  it('reutiliza un pendiente manual con el mismo nombre normalizado', async () => {
    mockStore.saveShoppingItem({
      id: 'manual-manzana',
      householdId: HOUSEHOLD.id,
      productId: null,
      name: '  manzana ',
      quantityMilli: 1000,
      unit: 'UNIT',
      source: 'MANUAL',
      status: 'PENDING',
      addedBy: null,
      boughtBy: null,
      boughtAt: null,
      createdAt: '2026-01-09T09:00:00.000Z',
      updatedAt: '2026-01-09T09:00:00.000Z',
      deletedAt: null,
      syncStatus: 'SYNCED',
      localRevision: 0,
      rejectedReason: null,
      everSynced: true,
    });
    mockLoadSnapshot.mockImplementation(() => ({
      ...mockSnapshot,
      shoppingItems: mockStore.listShoppingItems(HOUSEHOLD.id),
    }));

    const { getByTestId, queryByTestId, getByText } = await renderWithProviders(
      <NutritionScreen />,
    );

    expect(getByText('Ya en la lista')).toBeTruthy();
    expect(getByTestId('nutrition-suggestion-pending-FRUTA')).toBeTruthy();
    expect(queryByTestId('nutrition-suggestions-empty')).toBeNull();
    await fireEvent.press(getByTestId('nutrition-suggestion-add-FRUTA'));
    expect(mockStore.listShoppingItems(HOUSEHOLD.id)).toHaveLength(1);
    expect(mockStore.listShoppingItems(HOUSEHOLD.id)[0].source).toBe('MANUAL');
  });

  it('muestra estado vacío si no hay sugerencias', async () => {
    mockSnapshot = { ...buildSnapshot(), catalogFoods: [] };

    const { getByTestId, queryByTestId } = await renderWithProviders(<NutritionScreen />);

    expect(getByTestId('nutrition-suggestions-empty')).toBeTruthy();
    expect(queryByTestId('nutrition-suggestion-FRUTA')).toBeNull();
  });

  it('sin red sigue calculando y mostrando sugerencias locales', async () => {
    mockOnline = false;

    const { getByTestId } = await renderWithProviders(<NutritionScreen />);

    expect(getByTestId('nutrition-offline-notice')).toBeTruthy();
    expect(getByTestId('nutrition-suggestion-FRUTA')).toBeTruthy();
  });
});
