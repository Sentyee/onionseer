import { fireEvent, waitFor } from '@testing-library/react-native';

import type { FoodCatalogEntry, ShelfLifeRule } from '@/src/features/catalog/domain/catalog';
import type { Household } from '@/src/features/household/domain/household';
import { useSyncRuntimeStore } from '@/src/features/inventory/data/sync/syncStateStore';
import type { Product } from '@/src/features/inventory/domain/types';
import type { ShoppingItem } from '@/src/features/shopping/domain/types';
import ShoppingScreen from '@/src/features/shopping/ui/ShoppingScreen';
import { MemoryCatalogRepository } from '../test-utils/memoryCatalogRepository';
import { MemoryInventoryStore, createTestContext } from '../test-utils/memoryInventoryStore';
import { renderWithProviders } from '../test-utils/render';

const HOUSEHOLD: Household = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Casa',
  currency: 'EUR',
  timezone: 'Europe/Madrid',
  role: 'ADMIN',
  createdAt: '2026-01-01T10:00:00Z',
  updatedAt: '2026-01-01T10:00:00Z',
};

const mockBack = jest.fn();
const mockPush = jest.fn();

jest.mock('expo-router', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    useRouter: () => ({ push: mockPush, replace: jest.fn(), back: mockBack }),
    useLocalSearchParams: () => ({}),
    useFocusEffect: (callback: () => void) => {
      React.useEffect(callback, [callback]);
    },
    Redirect: ({ href }: { href: string }) =>
      React.createElement(Text, { testID: 'redirect' }, href),
  };
});

const mockStore = new MemoryInventoryStore();
const mockCatalog = new MemoryCatalogRepository();
const mockContext = {
  ...createTestContext(),
  catalog: mockCatalog,
  timezoneFor: () => HOUSEHOLD.timezone,
};

const LECHE_FOOD: FoodCatalogEntry = {
  id: 'food-leche',
  nameEs: 'Leche',
  nameEn: 'Milk',
  foodGroup: 'LACTEO',
  defaultUnit: 'L',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};
const CALABAZA_FOOD: FoodCatalogEntry = {
  id: 'food-calabaza',
  nameEs: 'Calabaza',
  nameEn: 'Pumpkin',
  foodGroup: 'VERDURA',
  defaultUnit: 'KG',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function rule(
  id: string,
  foodId: string,
  location: ShelfLifeRule['location'],
  state: ShelfLifeRule['state'],
  days: number,
): ShelfLifeRule {
  return {
    id,
    foodId,
    foodGroup: null,
    location,
    state,
    days,
    notesEs: null,
    notesEn: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

jest.mock('@/src/services', () => ({
  getAppDatabase: () => ({}),
  getCatalogRepository: () => mockCatalog,
  getInventoryStore: () => mockStore,
  getSyncScheduler: () => ({ triggerNow: jest.fn(async () => undefined) }),
  get inventoryContext() {
    return mockContext;
  },
}));

const mockListCachedHouseholds = jest.fn();
let mockHouseholds: Household[] = [];

jest.mock('@/src/features/household/data/householdRepository', () => ({
  listCachedHouseholds: () => mockListCachedHouseholds(),
}));

const mockLogout = jest.fn();
let mockSessionState: Record<string, unknown> = {};

jest.mock('@/src/features/auth/data/sessionStore', () => ({
  useSessionStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector(mockSessionState),
}));

const mockUseIsOnline = jest.fn();

jest.mock('@/src/core/network/useIsOnline', () => ({
  useIsOnline: () => mockUseIsOnline(),
}));

function seedProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'p1',
    householdId: HOUSEHOLD.id,
    catalogFoodId: null,
    name: 'Leche',
    barcode: null,
    foodGroup: null,
    defaultUnit: 'L',
    isPriority: false,
    minQuantityMilli: null,
    createdAt: '2026-06-01T10:00:00.000Z',
    updatedAt: '2026-06-01T10:00:00.000Z',
    deletedAt: null,
    syncStatus: 'SYNCED',
    localRevision: 0,
    rejectedReason: null,
    everSynced: true,
    ...overrides,
  };
}

function seedShopping(overrides: Partial<ShoppingItem> = {}): ShoppingItem {
  return {
    id: 's1',
    householdId: HOUSEHOLD.id,
    productId: 'p1',
    name: 'Leche',
    quantityMilli: 1000,
    unit: 'L',
    source: 'MANUAL',
    status: 'PENDING',
    addedBy: null,
    boughtBy: null,
    boughtAt: null,
    createdAt: '2026-06-03T10:00:00.000Z',
    updatedAt: '2026-06-03T10:00:00.000Z',
    deletedAt: null,
    syncStatus: 'PENDING_UPSERT',
    localRevision: 1,
    rejectedReason: null,
    everSynced: false,
    ...overrides,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockStore.clear();
  mockStore.addHousehold(HOUSEHOLD.id);
  mockCatalog.foods.clear();
  mockCatalog.rules.clear();
  mockCatalog.applySync(
    [LECHE_FOOD, CALABAZA_FOOD],
    [
      rule('r-leche-pantry', LECHE_FOOD.id, 'PANTRY', 'SEALED', 7),
      rule('r-leche-fridge', LECHE_FOOD.id, 'FRIDGE', 'SEALED', 10),
      rule('r-calabaza-pantry', CALABAZA_FOOD.id, 'PANTRY', 'SEALED', 90),
    ],
    '2026-01-01T00:00:00.000Z',
  );
  mockHouseholds = [HOUSEHOLD];
  mockListCachedHouseholds.mockImplementation(() => mockHouseholds);
  mockSessionState = { activeHouseholdId: HOUSEHOLD.id, logout: mockLogout };
  mockUseIsOnline.mockReturnValue(true);
  useSyncRuntimeStore.getState().reset();
});

describe('ShoppingScreen', () => {
  it('muestra estado vacío, aviso offline, vuelve atrás y recalcula los automáticos', async () => {
    mockUseIsOnline.mockReturnValue(false);
    mockStore.products.set('p1', seedProduct({ isPriority: true, minQuantityMilli: 2000 }));

    const { getByTestId, getByText, queryByTestId } = await renderWithProviders(<ShoppingScreen />);

    expect(getByText('Lista de la compra')).toBeTruthy();
    expect(getByTestId('shopping-offline-notice')).toBeTruthy();
    expect(getByTestId('shopping-empty')).toBeTruthy();
    expect(queryByTestId(/^shopping-item-/)).toBeNull();

    await fireEvent.press(getByTestId('shopping-back'));
    expect(mockBack).toHaveBeenCalled();

    await fireEvent.press(getByTestId('shopping-prices'));
    expect(mockPush).toHaveBeenCalledWith('/prices');

    await fireEvent.press(getByTestId('shopping-refresh'));
    expect(mockStore.listShoppingItems(HOUSEHOLD.id)).toHaveLength(1);
    const generated = mockStore.listShoppingItems(HOUSEHOLD.id)[0];
    expect(generated).toMatchObject({
      productId: 'p1',
      quantityMilli: 2000,
      source: 'AUTO_PRIORITY',
      status: 'PENDING',
    });
    expect(getByTestId(`shopping-item-${generated.id}`)).toBeTruthy();
    expect(getByTestId(`shopping-source-${generated.id}`).props.children).toBe('Automático');
    expect(getByText('2 L')).toBeTruthy();
  });

  it('valida, crea, edita y borra un ítem manual', async () => {
    mockStore.products.set('p1', seedProduct());
    const { getByTestId, getByText, queryByTestId } = await renderWithProviders(<ShoppingScreen />);

    await fireEvent.press(getByTestId('shopping-new'));
    await fireEvent.press(getByTestId('shopping-form-save'));
    expect(getByText('Escribe un nombre para el ítem.')).toBeTruthy();
    expect(getByText('Escribe una cantidad.')).toBeTruthy();
    expect(mockStore.shoppingItems.size).toBe(0);

    await fireEvent.changeText(getByTestId('shopping-form-name'), 'Panes');
    await fireEvent.changeText(getByTestId('shopping-form-quantity'), '2');
    await fireEvent.press(getByTestId('shopping-form-save'));

    await waitFor(() => expect(mockStore.shoppingItems.size).toBe(1));
    const created = [...mockStore.shoppingItems.values()][0];
    expect(created).toMatchObject({
      name: 'Panes',
      quantityMilli: 2000,
      unit: 'UNIT',
      productId: null,
      source: 'MANUAL',
      status: 'PENDING',
      syncStatus: 'PENDING_UPSERT',
    });
    expect(getByTestId(`shopping-source-${created.id}`).props.children).toBe('Manual');

    await fireEvent.press(getByTestId(`shopping-edit-${created.id}`));
    expect(getByTestId('shopping-form-name').props.value).toBe('Panes');
    await fireEvent.changeText(getByTestId('shopping-form-name'), 'Panes integrales');
    await fireEvent.changeText(getByTestId('shopping-form-quantity'), '1.5');
    await fireEvent.press(getByTestId('shopping-form-save'));

    await waitFor(() =>
      expect(mockStore.getShoppingItem(HOUSEHOLD.id, created.id)).toMatchObject({
        name: 'Panes integrales',
        quantityMilli: 1500,
        localRevision: 2,
      }),
    );

    await fireEvent.press(getByTestId(`shopping-delete-${created.id}`));
    await fireEvent.press(getByTestId(`confirm-delete-shopping-${created.id}`));
    await waitFor(() => expect(queryByTestId(`shopping-item-${created.id}`)).toBeNull());
    expect(mockStore.getShoppingItem(HOUSEHOLD.id, created.id)).toBeNull();
    expect(getByTestId('shopping-empty')).toBeTruthy();
  });

  it('vincula un producto en el alta manual, convierte un automático editado y avisa duplicados', async () => {
    mockStore.products.set('p1', seedProduct());
    mockStore.shoppingItems.set(
      'auto',
      seedShopping({
        id: 'auto',
        source: 'AUTO_PRIORITY',
        everSynced: true,
        syncStatus: 'SYNCED',
        localRevision: 0,
      }),
    );
    const { getByTestId, getByText } = await renderWithProviders(<ShoppingScreen />);

    await fireEvent.press(getByTestId('shopping-edit-auto'));
    expect(getByTestId('shopping-form-name').props.value).toBe('Leche');
    await fireEvent.changeText(getByTestId('shopping-form-name'), 'Leche entera');
    await fireEvent.press(getByTestId('shopping-form-save'));
    await waitFor(() =>
      expect(mockStore.getShoppingItem(HOUSEHOLD.id, 'auto')).toMatchObject({
        source: 'MANUAL',
        name: 'Leche entera',
        productId: 'p1',
        syncStatus: 'PENDING_UPSERT',
      }),
    );

    mockStore.shoppingItems.clear();
    await fireEvent.press(getByTestId('shopping-new'));
    await fireEvent.press(getByTestId('shopping-form-product-p1'));
    expect(getByTestId('shopping-form-name').props.value).toBe('Leche');
    await fireEvent.changeText(getByTestId('shopping-form-quantity'), '2');
    await fireEvent.press(getByTestId('shopping-form-save'));
    await waitFor(() => expect(mockStore.shoppingItems.size).toBe(1));
    const linked = [...mockStore.shoppingItems.values()][0];
    expect(linked).toMatchObject({
      productId: 'p1',
      name: 'Leche',
      unit: 'L',
      source: 'MANUAL',
    });

    await fireEvent.press(getByTestId('shopping-new'));
    await fireEvent.press(getByTestId('shopping-form-product-p1'));
    await fireEvent.changeText(getByTestId('shopping-form-quantity'), '1');
    await fireEvent.press(getByTestId('shopping-form-save'));
    expect(getByText('Ya hay un ítem pendiente para ese producto.')).toBeTruthy();
    expect(mockStore.shoppingItems.size).toBe(1);
  });

  it('compra un ítem con producto usando la caducidad calculada y crea el automático restante', async () => {
    mockStore.products.set(
      'p1',
      seedProduct({
        isPriority: true,
        minQuantityMilli: 2000,
        catalogFoodId: LECHE_FOOD.id,
      }),
    );
    mockStore.shoppingItems.set(
      's1',
      seedShopping({
        id: 's1',
        productId: 'p1',
        quantityMilli: 2000,
        source: 'AUTO_PRIORITY',
        everSynced: true,
        syncStatus: 'SYNCED',
        localRevision: 0,
      }),
    );

    const { getByTestId, getByText, queryByTestId } = await renderWithProviders(<ShoppingScreen />);

    await fireEvent.press(getByTestId('shopping-buy-s1'));
    expect(getByTestId('buy-quantity').props.value).toBe('2');

    await fireEvent.press(getByTestId('buy-confirm'));
    expect(getByText('Elige una ubicación para el lote.')).toBeTruthy();
    expect(mockStore.items.size).toBe(0);

    await fireEvent.press(getByTestId('buy-location-FRIDGE'));
    expect(getByTestId('buy-expires-on').props.value).toBe('2026-06-25');
    expect(getByTestId('buy-expiry-origin').props.children.join('')).toBe(
      'Origen de la caducidad: Regla de vida útil',
    );

    await fireEvent.changeText(getByTestId('buy-quantity'), '1');
    await fireEvent.press(getByTestId('buy-confirm'));

    await waitFor(() => expect(mockStore.items.size).toBe(1));
    const batch = [...mockStore.items.values()][0];
    expect(batch).toMatchObject({
      productId: 'p1',
      kind: 'INGREDIENT',
      state: 'SEALED',
      quantityMilli: 1000,
      unit: 'L',
      location: 'FRIDGE',
      expiresOn: '2026-06-25',
      expirySource: 'RULE',
      syncStatus: 'PENDING_UPSERT',
      everSynced: false,
    });
    const movement = [...mockStore.movements.values()][0];
    expect(movement).toMatchObject({
      itemId: batch.id,
      type: 'ADD',
      quantityDeltaMilli: 1000,
      toLocation: 'FRIDGE',
    });
    expect(mockStore.getShoppingItem(HOUSEHOLD.id, 's1')).toMatchObject({
      status: 'BOUGHT',
      productId: 'p1',
      unit: 'L',
      boughtAt: batch.createdAt,
      syncStatus: 'PENDING_UPSERT',
    });

    const pending = mockStore
      .listShoppingItems(HOUSEHOLD.id)
      .filter((item) => item.status === 'PENDING' && item.deletedAt === null);
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({
      productId: 'p1',
      quantityMilli: 1000,
      source: 'AUTO_PRIORITY',
    });
    expect(pending[0].id).not.toBe('s1');
    expect(getByTestId(`shopping-item-${pending[0].id}`)).toBeTruthy();
    expect(queryByTestId('buy-form')).toBeNull();
    expect(queryByTestId('shopping-item-s1')).toBeNull();
  });

  it('compra un ítem sin producto creando uno nuevo con sugerencia de catálogo y regla', async () => {
    mockStore.products.clear();
    mockStore.shoppingItems.set(
      'manual',
      seedShopping({
        id: 'manual',
        productId: null,
        name: 'Leche nueva',
        quantityMilli: 2000,
        unit: 'L',
        source: 'MANUAL',
        everSynced: false,
        syncStatus: 'PENDING_UPSERT',
      }),
    );
    const { getByTestId, getByText } = await renderWithProviders(<ShoppingScreen />);

    await fireEvent.press(getByTestId('shopping-buy-manual'));
    await fireEvent.press(getByTestId('buy-confirm'));
    expect(getByText('Elige una ubicación para el lote.')).toBeTruthy();
    expect(getByText('Elige un producto existente o crea uno nuevo.')).toBeTruthy();

    await fireEvent.press(getByTestId('buy-location-PANTRY'));
    await fireEvent.press(getByTestId('buy-product-new'));
    await fireEvent.changeText(getByTestId('buy-new-product-name'), 'Leche fresca');
    expect(getByTestId('buy-new-product-catalog-selected').props.children.join('')).toBe(
      'Leche · Sugerido automáticamente',
    );
    expect(getByTestId('buy-expires-on').props.value).toBe('2026-06-22');

    await fireEvent.changeText(getByTestId('buy-quantity'), '3');
    await fireEvent.press(getByTestId('buy-confirm'));

    await waitFor(() => expect(mockStore.products.size).toBe(1));
    const product = [...mockStore.products.values()][0];
    expect(product).toMatchObject({
      name: 'Leche fresca',
      defaultUnit: 'L',
      catalogFoodId: LECHE_FOOD.id,
      isPriority: false,
      syncStatus: 'PENDING_UPSERT',
      everSynced: false,
    });
    const batch = [...mockStore.items.values()][0];
    expect(batch).toMatchObject({
      productId: product.id,
      quantityMilli: 3000,
      unit: 'L',
      location: 'PANTRY',
      expiresOn: '2026-06-22',
      expirySource: 'RULE',
    });
    expect(mockStore.getShoppingItem(HOUSEHOLD.id, 'manual')).toMatchObject({
      status: 'BOUGHT',
      productId: product.id,
      unit: 'L',
    });
    expect(getByTestId('shopping-empty')).toBeTruthy();
  });

  it('avisa si falta regla al comprar un producto nuevo sin caducidad manual', async () => {
    mockStore.products.clear();
    mockStore.shoppingItems.set(
      'manual',
      seedShopping({
        id: 'manual',
        productId: null,
        name: 'Manual',
        quantityMilli: 1000,
        unit: 'UNIT',
        source: 'MANUAL',
        everSynced: false,
      }),
    );
    const { getByTestId, getByText, queryByTestId } = await renderWithProviders(<ShoppingScreen />);

    await fireEvent.press(getByTestId('shopping-buy-manual'));
    await fireEvent.press(getByTestId('buy-location-PANTRY'));
    await fireEvent.press(getByTestId('buy-product-new'));
    await fireEvent.changeText(getByTestId('buy-new-product-name'), 'Producto sin regla');
    expect(getByText(/No hay regla para este alimento/)).toBeTruthy();
    expect(getByTestId('buy-expiry-missing')).toBeTruthy();

    await fireEvent.changeText(getByTestId('buy-expires-on'), '2026-12-31');
    expect(queryByTestId('buy-expiry-missing')).toBeNull();
    expect(getByTestId('buy-expiry-origin').props.children.join('')).toBe(
      'Origen de la caducidad: Fecha manual',
    );
  });
});
