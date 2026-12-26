import { act, fireEvent, waitFor } from '@testing-library/react-native';

import type { Household } from '@/src/features/household/domain/household';
import { useSyncRuntimeStore } from '@/src/features/inventory/data/sync/syncStateStore';
import type {
  InventoryItem,
  InventoryMovement,
  Product,
} from '@/src/features/inventory/domain/types';
import InventoryScreen from '@/src/features/inventory/ui/InventoryScreen';
import { ItemEditScreen, ItemNewScreen } from '@/src/features/inventory/ui/ItemFormScreen';
import ProductsScreen from '@/src/features/inventory/ui/ProductsScreen';
import { useInventoryUiStore } from '@/src/features/inventory/ui/inventoryUiStore';
import type { FoodCatalogEntry, ShelfLifeRule } from '@/src/features/catalog/domain/catalog';
import { MemoryCatalogRepository } from '../test-utils/memoryCatalogRepository';
import { MemoryInventoryStore, createTestContext } from '../test-utils/memoryInventoryStore';
import { renderWithProviders } from '../test-utils/render';

function textOf(element: { props: { children?: unknown } }): string {
  const children = element.props.children;
  if (Array.isArray(children)) {
    return children
      .map((child) => (typeof child === 'string' || typeof child === 'number' ? String(child) : ''))
      .join('');
  }
  return typeof children === 'string' || typeof children === 'number' ? String(children) : '';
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
const mockBack = jest.fn();
let mockSearchParams: Record<string, string | undefined> = {};

jest.mock('expo-router', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    useRouter: () => ({ push: mockPush, replace: jest.fn(), back: mockBack }),
    useLocalSearchParams: () => mockSearchParams,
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
  scope: { foodId?: string; foodGroup?: ShelfLifeRule['foodGroup'] },
  location: ShelfLifeRule['location'],
  state: ShelfLifeRule['state'],
  days: number,
): ShelfLifeRule {
  return {
    id,
    foodId: scope.foodId ?? null,
    foodGroup: scope.foodGroup ?? null,
    location,
    state,
    days,
    notesEs: null,
    notesEn: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

const mockTriggerNow = jest.fn(async () => undefined);

jest.mock('@/src/services', () => ({
  getAppDatabase: () => ({}),
  getCatalogRepository: () => mockCatalog,
  getInventoryStore: () => mockStore,
  getSyncScheduler: () => ({ triggerNow: mockTriggerNow }),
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

function seedItem(overrides: Partial<InventoryItem> = {}): InventoryItem {
  return {
    id: 'i1',
    householdId: HOUSEHOLD.id,
    productId: 'p1',
    kind: 'INGREDIENT',
    quantityMilli: 1000,
    unit: 'L',
    location: 'FRIDGE',
    state: 'SEALED',
    purchasedOn: null,
    printedExpiry: null,
    locationSince: '2026-06-02T10:00:00.000Z',
    openedAt: null,
    thawedAt: null,
    expiresOn: '2026-07-01',
    expirySource: 'USER',
    recipeRef: null,
    portions: null,
    createdAt: '2026-06-02T10:00:00.000Z',
    updatedAt: '2026-06-02T10:00:00.000Z',
    deletedAt: null,
    syncStatus: 'SYNCED',
    localRevision: 0,
    rejectedReason: null,
    everSynced: true,
    ...overrides,
  };
}

function seedMovement(overrides: Partial<InventoryMovement> = {}): InventoryMovement {
  return {
    id: 'm1',
    householdId: HOUSEHOLD.id,
    itemId: 'i1',
    userId: null,
    type: 'ADD',
    quantityDeltaMilli: 1000,
    fromLocation: null,
    toLocation: 'FRIDGE',
    reason: null,
    createdAt: '2026-06-02T10:00:00.000Z',
    syncStatus: 'PENDING_UPSERT',
    rejectedReason: null,
    ...overrides,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockStore.clear();
  mockStore.products.set('p1', seedProduct());
  mockCatalog.foods.clear();
  mockCatalog.rules.clear();
  mockCatalog.applySync(
    [LECHE_FOOD, CALABAZA_FOOD],
    [
      rule('r-leche-pantry', { foodId: LECHE_FOOD.id }, 'PANTRY', 'SEALED', 7),
      rule('r-leche-fridge-opened', { foodId: LECHE_FOOD.id }, 'FRIDGE', 'OPENED', 3),
      rule('r-calabaza-pantry', { foodId: CALABAZA_FOOD.id }, 'PANTRY', 'SEALED', 90),
      rule('r-calabaza-fridge-open', { foodId: CALABAZA_FOOD.id }, 'FRIDGE', 'OPENED', 5),
      rule('r-calabaza-freezer', { foodId: CALABAZA_FOOD.id }, 'FREEZER', 'SEALED', 300),
      rule('r-calabaza-thawed', { foodId: CALABAZA_FOOD.id }, null, 'THAWED', 2),
    ],
    '2026-01-01T00:00:00.000Z',
  );
  mockHouseholds = [HOUSEHOLD];
  mockListCachedHouseholds.mockImplementation(() => mockHouseholds);
  mockSessionState = { activeHouseholdId: HOUSEHOLD.id, logout: mockLogout };
  mockLogout.mockResolvedValue(undefined);
  mockUseIsOnline.mockReturnValue(true);
  mockSearchParams = {};
  useInventoryUiStore.setState({ location: 'PANTRY' });
  useSyncRuntimeStore.getState().reset();
});

describe('InventoryScreen', () => {
  it('muestra cabecera, pestañas, estado vacío y los lotes de cada ubicación', async () => {
    mockStore.items.set(
      'i1',
      seedItem({ id: 'i1', productId: 'p1', location: 'FRIDGE', expiresOn: '2026-07-01' }),
    );
    mockStore.items.set(
      'i2',
      seedItem({
        id: 'i2',
        productId: null,
        kind: 'PREPARED_DISH',
        recipeRef: 'Lentejas',
        portions: 4,
        location: 'FREEZER',
        expiresOn: null,
        expirySource: null,
        unit: 'UNIT',
      }),
    );

    const { getByTestId, getByText, queryByTestId } = await renderWithProviders(
      <InventoryScreen />,
    );

    expect(getByTestId('inventory-household-name').props.children).toBe('Casa');
    expect(getByTestId('sync-indicator').props.children).toBe('Al día');
    expect(getByTestId('inventory-empty')).toBeTruthy();
    expect(getByText('No hay nada aquí todavía')).toBeTruthy();

    await fireEvent.press(getByTestId('inventory-tab-FRIDGE'));
    expect(getByTestId('inventory-item-i1')).toBeTruthy();
    expect(getByText('Leche')).toBeTruthy();
    expect(getByText('Caduca: 2026-07-01')).toBeTruthy();
    expect(queryByTestId('inventory-empty')).toBeNull();

    await fireEvent.press(getByTestId('inventory-tab-FREEZER'));
    expect(getByTestId('inventory-item-i2')).toBeTruthy();
    expect(getByText('Lentejas')).toBeTruthy();
    expect(getByText('Sin caducidad')).toBeTruthy();
    expect(getByText('4 raciones')).toBeTruthy();
  });

  it('busca por nombre y ordena por caducidad más próxima', async () => {
    mockStore.products.set('p2', seedProduct({ id: 'p2', name: 'Manzana', defaultUnit: 'KG' }));
    mockStore.items.set(
      'late',
      seedItem({
        id: 'late',
        productId: 'p1',
        location: 'PANTRY',
        expiresOn: '2026-08-01',
        createdAt: '2026-06-02T10:00:00.000Z',
      }),
    );
    mockStore.items.set(
      'soon',
      seedItem({
        id: 'soon',
        productId: 'p2',
        location: 'PANTRY',
        expiresOn: '2026-07-01',
        createdAt: '2026-06-03T10:00:00.000Z',
      }),
    );

    const { getByTestId, getByText, queryByText, getAllByTestId } = await renderWithProviders(
      <InventoryScreen />,
    );

    expect(getAllByTestId(/^inventory-item-/).map((card) => card.props.testID)).toEqual([
      'inventory-item-soon',
      'inventory-item-late',
    ]);

    await fireEvent.changeText(getByTestId('inventory-search'), 'manz');
    expect(getByText('Manzana')).toBeTruthy();
    expect(queryByText('Leche')).toBeNull();

    await fireEvent.changeText(getByTestId('inventory-search'), 'zzz');
    expect(getByText('Sin resultados')).toBeTruthy();

    await fireEvent.changeText(getByTestId('inventory-search'), 'late');
    expect(getByText('Sin resultados')).toBeTruthy();
  });

  it('navega a hogar, productos y alta, cierra sesión e indica pendientes u offline', async () => {
    mockStore.items.set('i1', seedItem({ syncStatus: 'PENDING_UPSERT', localRevision: 1 }));

    const { getByTestId } = await renderWithProviders(<InventoryScreen />);

    expect(getByTestId('sync-indicator').props.children).toBe('1 cambio pendiente');

    await fireEvent.press(getByTestId('inventory-change-household'));
    expect(mockPush).toHaveBeenCalledWith('/households');

    await fireEvent.press(getByTestId('inventory-products'));
    expect(mockPush).toHaveBeenCalledWith('/products');

    expect(getByTestId('inventory-stats').props.accessibilityLabel).toBe(
      'Estadísticas de desperdicio',
    );
    await fireEvent.press(getByTestId('inventory-stats'));
    expect(mockPush).toHaveBeenCalledWith('/stats');

    await fireEvent.press(getByTestId('nav-shopping'));
    expect(mockPush).toHaveBeenCalledWith('/shopping');

    await fireEvent.press(getByTestId('nav-settings'));
    expect(mockPush).toHaveBeenCalledWith('/settings');

    await fireEvent.press(getByTestId('inventory-notifications'));
    expect(mockPush).toHaveBeenCalledWith('/notifications');

    await fireEvent.press(getByTestId('inventory-add-item'));
    expect(mockPush).toHaveBeenCalledWith('/item/new');

    await fireEvent.press(getByTestId('inventory-scan'));
    expect(mockPush).toHaveBeenCalledWith('/scan');

    mockUseIsOnline.mockReturnValue(false);
    const offline = await renderWithProviders(<InventoryScreen />);
    expect(offline.getByTestId('sync-indicator').props.children).toBe('Sin conexión · 1 pendiente');
  });

  it('muestra solo sin conexión si no hay pendientes', async () => {
    mockUseIsOnline.mockReturnValue(false);
    const { getByTestId } = await renderWithProviders(<InventoryScreen />);
    expect(getByTestId('sync-indicator').props.children).toBe('Sin conexión');
  });

  it('muestra el estado real del motor, el aviso de rechazados y permite refrescar', async () => {
    mockStore.products.set(
      'pRejected',
      seedProduct({ id: 'pRejected', syncStatus: 'REJECTED', rejectedReason: 'NOT_FOUND' }),
    );
    useSyncRuntimeStore.setState({
      households: {
        [HOUSEHOLD.id]: {
          householdId: HOUSEHOLD.id,
          phase: 'syncing',
          pendingCount: 1,
          rejectedCount: 0,
          rejectionNotice: false,
          lastSyncedAt: null,
          version: 1,
        },
      },
    });
    mockStore.items.set(
      'i1',
      seedItem({ id: 'i1', syncStatus: 'PENDING_UPSERT', localRevision: 1 }),
    );

    const { getByTestId, getByText } = await renderWithProviders(<InventoryScreen />);
    expect(getByTestId('sync-indicator').props.children).toBe('Sincronizando…');
    expect(getByTestId('sync-rejected-notice')).toBeTruthy();
    expect(getByText(/no se pudieron sincronizar/)).toBeTruthy();

    const scroll = getByTestId('inventory-scroll');
    await act(async () => {
      scroll.props.refreshControl.props.onRefresh();
    });
    expect(mockTriggerNow).toHaveBeenCalledWith(HOUSEHOLD.id);

    useSyncRuntimeStore.setState({
      households: {
        [HOUSEHOLD.id]: {
          householdId: HOUSEHOLD.id,
          phase: 'error',
          pendingCount: 1,
          rejectedCount: 1,
          rejectionNotice: false,
          lastSyncedAt: null,
          version: 2,
        },
      },
    });
    const failed = await renderWithProviders(<InventoryScreen />);
    expect(failed.getByTestId('sync-indicator').props.children).toBe('No se pudo sincronizar');
  });

  it('los rechazados no cuentan como pendientes infinitos', async () => {
    mockStore.products.set(
      'pRejected',
      seedProduct({ id: 'pRejected', syncStatus: 'REJECTED', rejectedReason: 'NOT_FOUND' }),
    );
    const { getByTestId } = await renderWithProviders(<InventoryScreen />);
    expect(getByTestId('sync-indicator').props.children).toBe('Al día');
    expect(getByTestId('sync-rejected-notice')).toBeTruthy();
  });

  it('muestra la marca visual de caducidad según el día local del hogar', async () => {
    mockStore.items.set(
      'soon',
      seedItem({ id: 'soon', location: 'PANTRY', expiresOn: '2026-06-20', expirySource: 'USER' }),
    );
    mockStore.items.set(
      'today',
      seedItem({ id: 'today', location: 'PANTRY', expiresOn: '2026-06-15', expirySource: 'USER' }),
    );
    mockStore.items.set(
      'expired',
      seedItem({
        id: 'expired',
        location: 'PANTRY',
        expiresOn: '2026-06-14',
        expirySource: 'USER',
      }),
    );

    const { getByTestId } = await renderWithProviders(<InventoryScreen />);

    expect(textOf(getByTestId('expiry-badge-soon'))).toBe('Caduca en 5 días');
    expect(textOf(getByTestId('expiry-badge-today'))).toBe('Caduca hoy');
    expect(textOf(getByTestId('expiry-badge-expired'))).toBe('Caducado hace 1 día');
  });

  it('redirige al selector si no hay hogar activo', async () => {
    mockSessionState = { activeHouseholdId: null, logout: mockLogout };
    const { getByText } = await renderWithProviders(<InventoryScreen />);
    expect(getByText('/households')).toBeTruthy();
  });
});

describe('ItemFormScreen (alta)', () => {
  beforeEach(() => {
    useInventoryUiStore.setState({ location: 'FRIDGE' });
  });

  it('valida los campos obligatorios sin escribir en el repositorio', async () => {
    const { getByTestId, getByText } = await renderWithProviders(<ItemNewScreen />);

    expect(getByTestId('item-location').props.children).toEqual(['Ubicación', ': ', 'Nevera']);

    await fireEvent.press(getByTestId('item-save'));

    expect(getByText('Escribe una cantidad.')).toBeTruthy();
    expect(getByText('Elige un producto o crea uno nuevo.')).toBeTruthy();
    expect(mockStore.items.size).toBe(0);
    expect(mockBack).not.toHaveBeenCalled();
  });

  it('crea un lote de un producto existente con movimiento ADD y caducidad manual', async () => {
    const { getByTestId } = await renderWithProviders(<ItemNewScreen />);

    await fireEvent.press(getByTestId('item-product-p1'));
    await fireEvent.changeText(getByTestId('item-quantity'), '2');
    await fireEvent.press(getByTestId('item-unit-L'));
    await fireEvent.press(getByTestId('item-state-OPENED'));
    await fireEvent.changeText(getByTestId('item-purchased-on'), '2026-06-01');
    await fireEvent.changeText(getByTestId('item-printed-expiry'), '2026-12-01');
    await fireEvent.changeText(getByTestId('item-expires-on'), '2026-12-31');
    await fireEvent.press(getByTestId('item-save'));

    await waitFor(() => expect(mockBack).toHaveBeenCalled());

    expect(mockStore.items.size).toBe(1);
    const item = [...mockStore.items.values()][0];
    expect(item).toMatchObject({
      productId: 'p1',
      kind: 'INGREDIENT',
      quantityMilli: 2000,
      unit: 'L',
      location: 'FRIDGE',
      state: 'OPENED',
      purchasedOn: '2026-06-01',
      printedExpiry: '2026-12-01',
      expiresOn: '2026-12-31',
      expirySource: 'USER',
      syncStatus: 'PENDING_UPSERT',
      localRevision: 1,
    });
    expect(mockStore.movements.size).toBe(1);
    const movement = [...mockStore.movements.values()][0];
    expect(movement).toMatchObject({
      itemId: item.id,
      type: 'ADD',
      quantityDeltaMilli: 2000,
      fromLocation: null,
      toLocation: 'FRIDGE',
      syncStatus: 'PENDING_UPSERT',
    });
    expect(useInventoryUiStore.getState().location).toBe('FRIDGE');
  });

  it('crea producto y lote juntos con la creación rápida de producto', async () => {
    mockStore.products.clear();
    const { getByTestId } = await renderWithProviders(<ItemNewScreen />);

    await fireEvent.changeText(getByTestId('item-new-product-name'), 'Yogur');
    await fireEvent.changeText(getByTestId('item-new-product-barcode'), '750');
    await fireEvent.changeText(getByTestId('item-quantity'), '1.5');
    await fireEvent.press(getByTestId('item-save'));

    await waitFor(() => expect(mockBack).toHaveBeenCalled());

    expect(mockStore.products.size).toBe(1);
    const product = [...mockStore.products.values()][0];
    expect(product).toMatchObject({
      name: 'Yogur',
      barcode: '750',
      defaultUnit: 'UNIT',
      isPriority: false,
      minQuantityMilli: null,
      syncStatus: 'PENDING_UPSERT',
      localRevision: 1,
    });
    const item = [...mockStore.items.values()][0];
    expect(item.productId).toBe(product.id);
    expect(item.quantityMilli).toBe(1500);
    expect([...mockStore.movements.values()][0]).toMatchObject({
      type: 'ADD',
      quantityDeltaMilli: 1500,
    });
  });

  it('crea un plato preparado con notas y raciones y sin producto', async () => {
    const { getByTestId } = await renderWithProviders(<ItemNewScreen />);

    await fireEvent.press(getByTestId('item-kind-PREPARED_DISH'));
    await fireEvent.changeText(getByTestId('item-recipe-ref'), 'Lentejas');
    await fireEvent.changeText(getByTestId('item-portions'), '4');
    await fireEvent.changeText(getByTestId('item-quantity'), '2');
    await fireEvent.press(getByTestId('item-save'));

    await waitFor(() => expect(mockBack).toHaveBeenCalled());

    const item = [...mockStore.items.values()][0];
    expect(item).toMatchObject({
      kind: 'PREPARED_DISH',
      productId: null,
      recipeRef: 'Lentejas',
      portions: 4,
      quantityMilli: 2000,
      expiresOn: null,
      expirySource: null,
    });
    expect(mockStore.products.size).toBe(1);
  });

  it('muestra el error de fecha inválida sin guardar', async () => {
    const { getByTestId, getByText } = await renderWithProviders(<ItemNewScreen />);

    await fireEvent.press(getByTestId('item-product-p1'));
    await fireEvent.changeText(getByTestId('item-quantity'), '1');
    await fireEvent.changeText(getByTestId('item-expires-on'), '2026-02-30');
    await fireEvent.press(getByTestId('item-save'));

    expect(getByText('Usa una fecha válida con formato AAAA-MM-DD.')).toBeTruthy();
    expect(mockStore.items.size).toBe(0);
  });

  it('calcula la fecha con regla, la marca como manual al editarla y avisa si falta regla', async () => {
    mockStore.products.set(
      'pCal',
      seedProduct({
        id: 'pCal',
        name: 'Calabaza',
        catalogFoodId: CALABAZA_FOOD.id,
        defaultUnit: 'KG',
      }),
    );
    useInventoryUiStore.setState({ location: 'PANTRY' });
    const { getByTestId, queryByTestId } = await renderWithProviders(<ItemNewScreen />);

    await fireEvent.press(getByTestId('item-product-pCal'));
    await fireEvent.changeText(getByTestId('item-quantity'), '1');

    expect(getByTestId('item-expires-on').props.value).toBe('2026-09-13');
    expect(textOf(getByTestId('item-expiry-origin'))).toBe(
      'Origen de la caducidad: Regla de vida útil',
    );
    expect(queryByTestId('item-expiry-missing')).toBeNull();

    await fireEvent.changeText(getByTestId('item-expires-on'), '2026-07-01');
    expect(textOf(getByTestId('item-expiry-origin'))).toBe('Origen de la caducidad: Fecha manual');
    await fireEvent.press(getByTestId('item-save'));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    const saved = [...mockStore.items.values()][0];
    expect(saved).toMatchObject({
      productId: 'pCal',
      expiresOn: '2026-07-01',
      expirySource: 'USER',
    });

    // Sin coincidencia de catálogo ni regla: aviso visible y fecha vacía.
    mockStore.items.clear();
    mockStore.products.clear();
    mockBack.mockClear();
    const second = await renderWithProviders(<ItemNewScreen />);
    await fireEvent.changeText(second.getByTestId('item-new-product-name'), 'Producto raro');
    await fireEvent.changeText(second.getByTestId('item-quantity'), '1');
    expect(second.getByTestId('item-expiry-missing')).toBeTruthy();
    expect(second.getByTestId('item-expires-on').props.value).toBe('');
    await fireEvent.press(second.getByTestId('item-save'));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect([...mockStore.items.values()][0]).toMatchObject({
      expiresOn: null,
      expirySource: null,
    });
  });

  it('tolera fechas incompletas mientras se escriben sin romper la vista previa', async () => {
    useInventoryUiStore.setState({ location: 'PANTRY' });
    mockStore.products.set(
      'pCal',
      seedProduct({
        id: 'pCal',
        name: 'Calabaza',
        catalogFoodId: CALABAZA_FOOD.id,
        defaultUnit: 'KG',
      }),
    );
    const { getByTestId } = await renderWithProviders(<ItemNewScreen />);

    await fireEvent.press(getByTestId('item-product-pCal'));
    await fireEvent.changeText(getByTestId('item-quantity'), '1');
    await fireEvent.changeText(getByTestId('item-purchased-on'), '2026-0');

    expect(getByTestId('item-expiry-origin')).toBeTruthy();
    expect(getByTestId('item-expires-on').props.value).not.toBe('');
    expect(getByTestId('item-purchased-on').props.value).toBe('2026-0');

    await fireEvent.changeText(getByTestId('item-printed-expiry'), '2026-1');
    expect(getByTestId('item-expiry-origin')).toBeTruthy();

    await fireEvent.changeText(getByTestId('item-purchased-on'), '2026-01-10');
    await fireEvent.changeText(getByTestId('item-printed-expiry'), '');
    expect(getByTestId('item-expires-on').props.value).toBe('2026-04-10');
  });

  it('sugiere el alimento al crear producto rápido y no pisa la elección manual', async () => {
    mockStore.items.clear();
    mockStore.products.clear();
    useInventoryUiStore.setState({ location: 'PANTRY' });
    const { getByTestId } = await renderWithProviders(<ItemNewScreen />);

    await fireEvent.changeText(getByTestId('item-new-product-name'), 'Calabaza de mi huerto');
    expect(textOf(getByTestId('item-new-product-catalog-selected'))).toBe(
      'Calabaza · Sugerido automáticamente',
    );

    await fireEvent.changeText(getByTestId('item-new-product-catalog-search'), 'leche');
    await fireEvent.press(getByTestId(`item-new-product-catalog-option-${LECHE_FOOD.id}`));
    expect(textOf(getByTestId('item-new-product-catalog-selected'))).toBe(
      'Leche · Elegido manualmente',
    );
    await fireEvent.changeText(getByTestId('item-new-product-name'), 'Calabaza de mi huerto');
    expect(textOf(getByTestId('item-new-product-catalog-selected'))).toBe(
      'Leche · Elegido manualmente',
    );

    await fireEvent.press(getByTestId('item-new-product-catalog-clear'));
    expect(textOf(getByTestId('item-new-product-catalog-selected'))).toBe(
      'Sin catálogo (producto personalizado)',
    );
    await fireEvent.changeText(getByTestId('item-new-product-name'), 'Calabaza');
    expect(textOf(getByTestId('item-new-product-catalog-selected'))).toBe(
      'Sin catálogo (producto personalizado)',
    );

    await fireEvent.changeText(getByTestId('item-quantity'), '1');
    await fireEvent.press(getByTestId('item-save'));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    const product = [...mockStore.products.values()][0];
    expect(product.catalogFoodId).toBeNull();
  });

  it('muestra la seguridad alimentaria en el formulario', async () => {
    const { getByTestId } = await renderWithProviders(<ItemNewScreen />);
    expect(textOf(getByTestId('item-food-safety'))).toContain('estimaciones');
  });

  it('precarga un producto local reutilizado por el escáner con su unidad por defecto', async () => {
    mockSearchParams = { productId: 'p1' };
    const { getByTestId } = await renderWithProviders(<ItemNewScreen />);

    expect(getByTestId('item-product-p1').props.accessibilityState.selected).toBe(true);
    expect(getByTestId('item-unit-L').props.accessibilityState.selected).toBe(true);

    await fireEvent.changeText(getByTestId('item-quantity'), '1');
    await fireEvent.press(getByTestId('item-save'));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect([...mockStore.items.values()][0]).toMatchObject({
      productId: 'p1',
      unit: 'L',
      quantityMilli: 1000,
    });
  });

  it('precarga producto nuevo desde Open Food Facts y usa foodGroup como respaldo de caducidad', async () => {
    mockCatalog.applySync(
      [],
      [rule('r-lacteo-pantry', { foodGroup: 'LACTEO' }, 'PANTRY', 'SEALED', 10)],
      '2026-01-01T00:00:00.000Z',
    );
    useInventoryUiStore.setState({ location: 'PANTRY' });
    mockStore.products.clear();
    mockSearchParams = {
      name: 'Yogur griego',
      barcode: '8410000000000',
      unit: 'G',
      foodGroup: 'LACTEO',
    };
    const { getByTestId } = await renderWithProviders(<ItemNewScreen />);

    expect(getByTestId('item-new-product-name').props.value).toBe('Yogur griego');
    expect(getByTestId('item-new-product-barcode').props.value).toBe('8410000000000');
    expect(getByTestId('item-unit-G').props.accessibilityState.selected).toBe(true);
    expect(
      getByTestId('item-new-product-food-group-LACTEO').props.accessibilityState.selected,
    ).toBe(true);

    await fireEvent.changeText(getByTestId('item-purchased-on'), '2026-06-01');
    expect(getByTestId('item-expires-on').props.value).toBe('2026-06-11');

    await fireEvent.changeText(getByTestId('item-quantity'), '2');
    await fireEvent.press(getByTestId('item-save'));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());

    const product = [...mockStore.products.values()][0];
    expect(product).toMatchObject({
      name: 'Yogur griego',
      barcode: '8410000000000',
      defaultUnit: 'G',
      foodGroup: 'LACTEO',
      catalogFoodId: null,
    });
    expect([...mockStore.items.values()][0]).toMatchObject({
      productId: product.id,
      unit: 'G',
      expiresOn: '2026-06-11',
      expirySource: 'RULE',
    });
  });

  it('precarga alimento y grupo del catálogo cuando Open Food Facts los encuentra', async () => {
    mockStore.products.clear();
    mockSearchParams = {
      name: 'Leche entera',
      barcode: '8410000000001',
      unit: 'L',
      catalogFoodId: LECHE_FOOD.id,
      foodGroup: 'LACTEO',
    };
    const { getByTestId } = await renderWithProviders(<ItemNewScreen />);

    expect(textOf(getByTestId('item-new-product-catalog-selected'))).toBe(
      'Leche · Elegido manualmente',
    );
    expect(getByTestId('item-new-product-food-group-locked')).toBeTruthy();
    expect(
      getByTestId('item-new-product-food-group-LACTEO').props.accessibilityState.selected,
    ).toBe(true);

    await fireEvent.changeText(getByTestId('item-quantity'), '1');
    await fireEvent.press(getByTestId('item-save'));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect([...mockStore.products.values()][0]).toMatchObject({
      name: 'Leche entera',
      barcode: '8410000000001',
      defaultUnit: 'L',
      catalogFoodId: LECHE_FOOD.id,
      foodGroup: 'LACTEO',
    });
  });

  it('abre el alta manual con el código precargado y el aviso cuando el escáner no encuentra el producto', async () => {
    mockStore.products.clear();
    mockSearchParams = { barcode: '8410000000002', notice: 'not_found' };
    const { getByTestId } = await renderWithProviders(<ItemNewScreen />);

    expect(textOf(getByTestId('item-scan-notice'))).toContain('No se encontró en Open Food Facts');
    expect(getByTestId('item-new-product-barcode').props.value).toBe('8410000000002');
    expect(getByTestId('item-new-product-name').props.value).toBe('');

    await fireEvent.changeText(getByTestId('item-new-product-name'), 'Conserva casera');
    await fireEvent.press(getByTestId('item-new-product-food-group-PROTEINA'));
    await fireEvent.changeText(getByTestId('item-quantity'), '1');
    await fireEvent.press(getByTestId('item-save'));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect([...mockStore.products.values()][0]).toMatchObject({
      name: 'Conserva casera',
      barcode: '8410000000002',
      foodGroup: 'PROTEINA',
      catalogFoodId: null,
    });
  });
});

describe('ItemFormScreen (edición)', () => {
  it('edita un lote generando ADJUST y vuelve atrás', async () => {
    mockStore.items.set('i1', seedItem());
    mockSearchParams = { id: 'i1' };
    const { getByTestId } = await renderWithProviders(<ItemEditScreen />);

    await fireEvent.changeText(getByTestId('item-quantity'), '1.5');
    await fireEvent.changeText(getByTestId('item-expires-on'), '2026-08-01');
    await fireEvent.press(getByTestId('item-save'));

    await waitFor(() => expect(mockBack).toHaveBeenCalled());

    const item = mockStore.items.get('i1');
    expect(item).toMatchObject({
      quantityMilli: 1500,
      expiresOn: '2026-08-01',
      expirySource: 'USER',
      location: 'FRIDGE',
      locationSince: '2026-06-02T10:00:00.000Z',
      syncStatus: 'PENDING_UPSERT',
      localRevision: 1,
    });
    const movement = [...mockStore.movements.values()][0];
    expect(movement).toMatchObject({
      type: 'ADJUST',
      quantityDeltaMilli: 500,
      fromLocation: null,
      toLocation: null,
      syncStatus: 'PENDING_UPSERT',
    });
  });

  it('mueve el lote a otra ubicación y recalcula la caducidad', async () => {
    mockStore.items.set('i1', seedItem());
    mockSearchParams = { id: 'i1' };
    const { getByTestId } = await renderWithProviders(<ItemEditScreen />);

    await fireEvent.press(getByTestId('item-move'));
    await fireEvent.press(getByTestId('move-to-FREEZER'));

    await waitFor(() => expect(mockBack).toHaveBeenCalled());

    const item = mockStore.items.get('i1');
    expect(item).toMatchObject({
      location: 'FREEZER',
      expiresOn: null,
      expirySource: null,
      syncStatus: 'PENDING_UPSERT',
      localRevision: 1,
    });
    expect(item?.locationSince).not.toBe('2026-06-02T10:00:00.000Z');
    expect([...mockStore.movements.values()][0]).toMatchObject({
      type: 'MOVE',
      quantityDeltaMilli: null,
      fromLocation: 'FRIDGE',
      toLocation: 'FREEZER',
    });
    expect(useInventoryUiStore.getState().location).toBe('FREEZER');
  });

  it('pide confirmación antes de borrar un lote sincronizado', async () => {
    mockStore.items.set('i1', seedItem());
    mockSearchParams = { id: 'i1' };
    const { getByTestId, queryByTestId } = await renderWithProviders(<ItemEditScreen />);

    await fireEvent.press(getByTestId('item-delete'));
    expect(getByTestId('confirm-delete-item')).toBeTruthy();
    await fireEvent.press(getByTestId('cancel-delete-item'));
    expect(queryByTestId('confirm-delete-item')).toBeNull();
    expect(mockStore.items.get('i1')?.deletedAt).toBeNull();

    await fireEvent.press(getByTestId('item-delete'));
    await fireEvent.press(getByTestId('confirm-delete-item'));

    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockStore.items.get('i1')).toMatchObject({
      syncStatus: 'PENDING_DELETE',
      localRevision: 1,
    });
    expect(mockStore.items.get('i1')?.deletedAt).not.toBeNull();
  });

  it('borra físicamente un lote nunca sincronizado y sus movimientos', async () => {
    mockStore.items.set(
      'i1',
      seedItem({ syncStatus: 'PENDING_UPSERT', localRevision: 1, everSynced: false }),
    );
    mockStore.movements.set('m1', seedMovement());
    mockSearchParams = { id: 'i1' };
    const { getByTestId } = await renderWithProviders(<ItemEditScreen />);

    await fireEvent.press(getByTestId('item-delete'));
    await fireEvent.press(getByTestId('confirm-delete-item'));

    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockStore.items.has('i1')).toBe(false);
    expect(mockStore.movements.size).toBe(0);
  });

  it('muestra lote no encontrado si el id no existe', async () => {
    mockSearchParams = { id: 'missing' };
    const { getByTestId, getByText } = await renderWithProviders(<ItemEditScreen />);

    expect(getByText('Lote no encontrado')).toBeTruthy();
    await fireEvent.press(getByTestId('item-back'));
    expect(mockBack).toHaveBeenCalled();
  });

  it('muestra la marca de caducidad en el detalle', async () => {
    mockStore.items.set('i1', seedItem({ expiresOn: '2026-06-20', expirySource: 'USER' }));
    mockSearchParams = { id: 'i1' };
    const { getByTestId } = await renderWithProviders(<ItemEditScreen />);
    expect(textOf(getByTestId('item-expiry-badge'))).toBe('Caduca en 5 días');
  });

  it('abre un lote SEALED de nevera y fija opened_at con movimiento OPEN', async () => {
    mockStore.products.set(
      'pCal',
      seedProduct({
        id: 'pCal',
        name: 'Calabaza',
        catalogFoodId: CALABAZA_FOOD.id,
        defaultUnit: 'KG',
      }),
    );
    mockStore.items.set(
      'i1',
      seedItem({
        id: 'i1',
        productId: 'pCal',
        unit: 'KG',
        location: 'FRIDGE',
        state: 'SEALED',
        expiresOn: null,
        expirySource: null,
        openedAt: null,
      }),
    );
    mockSearchParams = { id: 'i1' };
    const { getByTestId, queryByTestId } = await renderWithProviders(<ItemEditScreen />);

    expect(queryByTestId('item-thaw')).toBeNull();
    await fireEvent.press(getByTestId('item-open'));

    const item = mockStore.items.get('i1');
    expect(item).toMatchObject({
      state: 'OPENED',
      expiresOn: '2026-06-20',
      expirySource: 'RULE',
      syncStatus: 'PENDING_UPSERT',
    });
    expect(item?.openedAt).not.toBeNull();
    expect([...mockStore.movements.values()][0]).toMatchObject({
      type: 'OPEN',
      quantityDeltaMilli: null,
    });
    expect(queryByTestId('item-open')).toBeNull();
  });

  it('descongela desde el congelador, muestra el aviso y permite moverlo a nevera conservando la fecha', async () => {
    mockStore.products.set(
      'pCal',
      seedProduct({
        id: 'pCal',
        name: 'Calabaza',
        catalogFoodId: CALABAZA_FOOD.id,
        defaultUnit: 'KG',
      }),
    );
    mockStore.items.set(
      'i1',
      seedItem({
        id: 'i1',
        productId: 'pCal',
        unit: 'KG',
        location: 'FREEZER',
        state: 'SEALED',
        expiresOn: '2027-04-11',
        expirySource: 'RULE',
        openedAt: null,
        thawedAt: null,
      }),
    );
    mockSearchParams = { id: 'i1' };
    const { getByTestId, getByText, queryByTestId } = await renderWithProviders(<ItemEditScreen />);

    expect(queryByTestId('item-open')).toBeNull();
    await fireEvent.press(getByTestId('item-thaw'));

    expect(mockStore.items.get('i1')).toMatchObject({
      state: 'THAWED',
      location: 'FREEZER',
      expiresOn: '2026-06-17',
      expirySource: 'RULE',
    });
    expect(mockStore.items.get('i1')?.thawedAt).not.toBeNull();
    expect([...mockStore.movements.values()][0]).toMatchObject({ type: 'THAW' });
    expect(getByTestId('item-thawed-notice')).toBeTruthy();
    expect(getByText(/no lo recongeles/)).toBeTruthy();
    expect(queryByTestId('item-thaw')).toBeNull();

    await fireEvent.press(getByTestId('item-move-fridge'));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockStore.items.get('i1')).toMatchObject({
      state: 'THAWED',
      location: 'FRIDGE',
      expiresOn: '2026-06-17',
      expirySource: 'RULE',
    });
    expect([...mockStore.movements.values()].some((movement) => movement.type === 'MOVE')).toBe(
      true,
    );
  });

  it('consume parte de un lote y actualiza la cantidad sin salir del formulario', async () => {
    mockStore.items.set('i1', seedItem({ quantityMilli: 1000 }));
    mockSearchParams = { id: 'i1' };
    const { getByTestId } = await renderWithProviders(<ItemEditScreen />);

    await fireEvent.press(getByTestId('item-consume'));
    expect(getByTestId('item-consume-quantity').props.value).toBe('1');
    await fireEvent.changeText(getByTestId('item-consume-quantity'), '0.4');
    await fireEvent.press(getByTestId('confirm-consume-item'));

    expect(mockStore.items.get('i1')).toMatchObject({
      quantityMilli: 600,
      deletedAt: null,
      syncStatus: 'PENDING_UPSERT',
      localRevision: 1,
    });
    expect(mockBack).not.toHaveBeenCalled();
    expect(getByTestId('item-quantity').props.value).toBe('0.6');
    const movement = [...mockStore.movements.values()].find(
      (candidate) => candidate.type === 'CONSUME',
    );
    expect(movement).toMatchObject({
      type: 'CONSUME',
      quantityDeltaMilli: -400,
      reason: null,
      syncStatus: 'PENDING_UPSERT',
    });
  });

  it('al consumir lo último de un lote sincronizado lo borra lógicamente y vuelve atrás', async () => {
    mockStore.items.set('i1', seedItem({ quantityMilli: 1000 }));
    mockSearchParams = { id: 'i1' };
    const { getByTestId } = await renderWithProviders(<ItemEditScreen />);

    await fireEvent.press(getByTestId('item-consume'));
    await fireEvent.press(getByTestId('confirm-consume-item'));

    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockStore.items.get('i1')).toMatchObject({
      quantityMilli: 0,
      syncStatus: 'PENDING_DELETE',
      localRevision: 1,
    });
    expect(mockStore.items.get('i1')?.deletedAt).not.toBeNull();
    expect(
      [...mockStore.movements.values()].find((candidate) => candidate.type === 'CONSUME'),
    ).toMatchObject({ quantityDeltaMilli: -1000 });
  });

  it('no permite consumir más cantidad de la que queda en el lote', async () => {
    mockStore.items.set('i1', seedItem({ quantityMilli: 1000 }));
    mockSearchParams = { id: 'i1' };
    const { getByTestId, getByText } = await renderWithProviders(<ItemEditScreen />);

    await fireEvent.press(getByTestId('item-consume'));
    await fireEvent.changeText(getByTestId('item-consume-quantity'), '2');
    await fireEvent.press(getByTestId('confirm-consume-item'));

    expect(getByText('La cantidad no puede superar lo que queda en el lote.')).toBeTruthy();
    expect(mockStore.items.get('i1')?.quantityMilli).toBe(1000);
    expect(mockStore.movements.size).toBe(0);
  });

  it('descartar exige motivo, guarda DISCARD parcial y vuelve atrás al agotar el lote', async () => {
    mockStore.items.set('i1', seedItem({ quantityMilli: 1000 }));
    mockSearchParams = { id: 'i1' };
    const { getByTestId, getByText } = await renderWithProviders(<ItemEditScreen />);

    await fireEvent.press(getByTestId('item-discard'));
    expect(getByTestId('item-discard-quantity').props.value).toBe('1');
    await fireEvent.changeText(getByTestId('item-discard-quantity'), '0.5');
    await fireEvent.press(getByTestId('confirm-discard-item'));
    expect(getByText('Indica por qué lo tiras.')).toBeTruthy();
    expect(mockStore.items.get('i1')?.quantityMilli).toBe(1000);
    expect(mockStore.movements.size).toBe(0);

    await fireEvent.changeText(getByTestId('item-discard-reason'), ' Caducado ');
    await fireEvent.press(getByTestId('confirm-discard-item'));

    expect(mockStore.items.get('i1')).toMatchObject({
      quantityMilli: 500,
      syncStatus: 'PENDING_UPSERT',
      localRevision: 1,
    });
    expect(mockBack).not.toHaveBeenCalled();
    expect(
      [...mockStore.movements.values()].find((candidate) => candidate.type === 'DISCARD'),
    ).toMatchObject({ type: 'DISCARD', quantityDeltaMilli: -500, reason: 'Caducado' });

    await fireEvent.press(getByTestId('item-discard'));
    expect(getByTestId('item-discard-quantity').props.value).toBe('0.5');
    await fireEvent.changeText(getByTestId('item-discard-reason'), 'Malo');
    await fireEvent.press(getByTestId('confirm-discard-item'));

    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockStore.items.get('i1')).toMatchObject({
      quantityMilli: 0,
      syncStatus: 'PENDING_DELETE',
      localRevision: 2,
    });
    expect(mockStore.items.get('i1')?.deletedAt).not.toBeNull();
    expect(
      [...mockStore.movements.values()].filter((candidate) => candidate.type === 'DISCARD'),
    ).toHaveLength(2);
  });
});

describe('ProductsScreen', () => {
  it('sugiere Leche al escribir el nombre, la marca como automática y guarda el vínculo', async () => {
    mockStore.products.clear();
    const { getByTestId } = await renderWithProviders(<ProductsScreen />);

    await fireEvent.press(getByTestId('products-new'));
    await fireEvent.changeText(getByTestId('product-name'), 'Leche Pascual desnatada');
    expect(textOf(getByTestId('product-catalog-selected'))).toBe(
      'Leche · Sugerido automáticamente',
    );
    await fireEvent.press(getByTestId('product-save'));
    await waitFor(() => expect(mockStore.products.size).toBe(1));
    expect([...mockStore.products.values()][0].catalogFoodId).toBe(LECHE_FOOD.id);
  });

  it('permite cambiar o quitar el alimento y no vuelve a pisar la elección manual', async () => {
    mockStore.products.clear();
    const { getByTestId } = await renderWithProviders(<ProductsScreen />);

    await fireEvent.press(getByTestId('products-new'));
    await fireEvent.changeText(getByTestId('product-name'), 'Leche Pascual desnatada');
    expect(textOf(getByTestId('product-catalog-selected'))).toBe(
      'Leche · Sugerido automáticamente',
    );

    await fireEvent.changeText(getByTestId('product-catalog-search'), 'cala');
    await fireEvent.press(getByTestId(`product-catalog-option-${CALABAZA_FOOD.id}`));
    expect(textOf(getByTestId('product-catalog-selected'))).toBe('Calabaza · Elegido manualmente');
    await fireEvent.changeText(getByTestId('product-name'), 'Leche entera');
    expect(textOf(getByTestId('product-catalog-selected'))).toBe('Calabaza · Elegido manualmente');

    await fireEvent.press(getByTestId('product-catalog-clear'));
    expect(textOf(getByTestId('product-catalog-selected'))).toBe(
      'Sin catálogo (producto personalizado)',
    );
    await fireEvent.changeText(getByTestId('product-name'), 'Calabaza de mi huerto');
    expect(textOf(getByTestId('product-catalog-selected'))).toBe(
      'Sin catálogo (producto personalizado)',
    );
    await fireEvent.press(getByTestId('product-save'));
    await waitFor(() => expect(mockStore.products.size).toBe(1));
    expect([...mockStore.products.values()][0].catalogFoodId).toBeNull();
  });

  it('al editar un producto con catálogo no sobrescribe el vínculo al cambiar el nombre', async () => {
    mockStore.products.set('p1', seedProduct({ catalogFoodId: LECHE_FOOD.id, name: 'Leche' }));
    const { getByTestId } = await renderWithProviders(<ProductsScreen />);

    await fireEvent.press(getByTestId('product-edit-p1'));
    expect(textOf(getByTestId('product-catalog-selected'))).toBe('Leche · Elegido manualmente');
    await fireEvent.changeText(getByTestId('product-name'), 'Calabaza de mi huerto');
    expect(textOf(getByTestId('product-catalog-selected'))).toBe('Leche · Elegido manualmente');
    await fireEvent.press(getByTestId('product-save'));
    await waitFor(() => expect(mockStore.products.get('p1')?.name).toBe('Calabaza de mi huerto'));
    expect(mockStore.products.get('p1')?.catalogFoodId).toBe(LECHE_FOOD.id);
  });

  it('muestra el estado vacío y permite volver atrás', async () => {
    mockStore.products.clear();
    const { getByTestId, getByText } = await renderWithProviders(<ProductsScreen />);

    expect(getByText('Productos')).toBeTruthy();
    expect(getByText('Aún no hay productos')).toBeTruthy();
    await fireEvent.press(getByTestId('products-back'));
    expect(mockBack).toHaveBeenCalled();
  });

  it('valida el nombre y crea un producto', async () => {
    mockStore.products.clear();
    const { getByTestId, getByText, queryByTestId } = await renderWithProviders(<ProductsScreen />);

    await fireEvent.press(getByTestId('products-new'));
    await fireEvent.press(getByTestId('product-save'));
    expect(getByText('Escribe un nombre para el producto.')).toBeTruthy();
    expect(mockStore.products.size).toBe(0);

    await fireEvent.changeText(getByTestId('product-name'), 'Leche');
    await fireEvent.changeText(getByTestId('product-barcode'), '123');
    await fireEvent.press(getByTestId('product-unit-L'));
    await fireEvent.press(getByTestId('product-save'));

    await waitFor(() => expect(mockStore.products.size).toBe(1));
    const product = [...mockStore.products.values()][0];
    expect(product).toMatchObject({
      name: 'Leche',
      barcode: '123',
      defaultUnit: 'L',
      isPriority: false,
      minQuantityMilli: null,
      syncStatus: 'PENDING_UPSERT',
      localRevision: 1,
    });
    expect(queryByTestId('product-name')).toBeNull();
  });

  it('edita un producto conservando prioridad y mínimo', async () => {
    mockStore.products.set(
      'p1',
      seedProduct({ isPriority: true, minQuantityMilli: 500, localRevision: 0 }),
    );
    const { getByTestId } = await renderWithProviders(<ProductsScreen />);

    await fireEvent.press(getByTestId('product-edit-p1'));
    await fireEvent.changeText(getByTestId('product-name'), 'Leche entera');
    await fireEvent.press(getByTestId('product-save'));

    await waitFor(() => expect(mockStore.products.get('p1')?.name).toBe('Leche entera'));
    expect(mockStore.products.get('p1')).toMatchObject({
      isPriority: true,
      minQuantityMilli: 500,
      syncStatus: 'PENDING_UPSERT',
      localRevision: 1,
    });
  });

  it('permite elegir un grupo de alimentos de respaldo y lo guarda en el producto', async () => {
    mockStore.products.clear();
    const { getByTestId } = await renderWithProviders(<ProductsScreen />);

    await fireEvent.press(getByTestId('products-new'));
    await fireEvent.changeText(getByTestId('product-name'), 'Yogur natural');
    await fireEvent.press(getByTestId('product-food-group-LACTEO'));
    await fireEvent.press(getByTestId('product-save'));

    await waitFor(() => expect(mockStore.products.size).toBe(1));
    expect([...mockStore.products.values()][0]).toMatchObject({
      name: 'Yogur natural',
      foodGroup: 'LACTEO',
      catalogFoodId: null,
    });
  });

  it('muestra el error legible al intentar borrar un producto con lotes activos', async () => {
    mockStore.items.set('i1', seedItem({ productId: 'p1' }));
    const { getByTestId, getByText } = await renderWithProviders(<ProductsScreen />);

    await fireEvent.press(getByTestId('product-delete-p1'));
    await fireEvent.press(getByTestId('confirm-delete-product'));

    expect(getByText('No se puede borrar el producto porque tiene lotes activos.')).toBeTruthy();
    expect(mockStore.products.get('p1')?.deletedAt).toBeNull();
    expect(mockStore.products.get('p1')?.syncStatus).toBe('SYNCED');
  });

  it('borra lógicamente un producto sincronizado sin lotes activos', async () => {
    mockStore.products.set('p1', seedProduct());
    const { getByTestId, queryByTestId } = await renderWithProviders(<ProductsScreen />);

    await fireEvent.press(getByTestId('product-delete-p1'));
    await fireEvent.press(getByTestId('confirm-delete-product'));

    await waitFor(() => expect(mockStore.products.get('p1')?.deletedAt).not.toBeNull());
    expect(mockStore.products.get('p1')).toMatchObject({
      syncStatus: 'PENDING_DELETE',
      localRevision: 1,
    });
    expect(queryByTestId('product-p1')).toBeNull();
  });

  it('exige un mínimo válido al marcar un producto como prioritario y muestra la etiqueta', async () => {
    mockStore.products.clear();
    const { getByTestId, getByText } = await renderWithProviders(<ProductsScreen />);

    await fireEvent.press(getByTestId('products-new'));
    await fireEvent.changeText(getByTestId('product-name'), 'Leche');
    await fireEvent.press(getByTestId('product-unit-L'));
    await fireEvent(getByTestId('product-priority'), 'valueChange', true);
    expect(getByTestId('product-min-quantity')).toBeTruthy();

    await fireEvent.press(getByTestId('product-save'));
    expect(getByText('Indica una cantidad mínima para un producto prioritario.')).toBeTruthy();
    expect(mockStore.products.size).toBe(0);

    await fireEvent.changeText(getByTestId('product-min-quantity'), '1.2345');
    await fireEvent.press(getByTestId('product-save'));
    expect(getByText('La cantidad mínima debe ser mayor que 0.')).toBeTruthy();
    expect(mockStore.products.size).toBe(0);

    await fireEvent.changeText(getByTestId('product-min-quantity'), '2');
    await fireEvent.press(getByTestId('product-save'));
    await waitFor(() => expect(mockStore.products.size).toBe(1));
    const product = [...mockStore.products.values()][0];
    expect(product).toMatchObject({
      name: 'Leche',
      defaultUnit: 'L',
      isPriority: true,
      minQuantityMilli: 2000,
      syncStatus: 'PENDING_UPSERT',
    });
    expect(getByText('Prioritario · mínimo 2 L')).toBeTruthy();
  });

  it('al editar un prioritario precarga el mínimo y al desactivar la prioridad lo limpia', async () => {
    mockStore.products.set('p1', seedProduct({ isPriority: true, minQuantityMilli: 1500 }));
    const { getByTestId, queryByTestId } = await renderWithProviders(<ProductsScreen />);

    await fireEvent.press(getByTestId('product-edit-p1'));
    expect(getByTestId('product-min-quantity').props.value).toBe('1.5');
    await fireEvent(getByTestId('product-priority'), 'valueChange', false);
    expect(queryByTestId('product-min-quantity')).toBeNull();
    await fireEvent.press(getByTestId('product-save'));

    await waitFor(() => expect(mockStore.products.get('p1')?.isPriority).toBe(false));
    expect(mockStore.products.get('p1')).toMatchObject({
      isPriority: false,
      minQuantityMilli: null,
      syncStatus: 'PENDING_UPSERT',
      localRevision: 1,
    });
  });
});
