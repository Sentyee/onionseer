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
const mockContext = createTestContext();

const mockTriggerNow = jest.fn(async () => undefined);

jest.mock('@/src/services', () => ({
  getAppDatabase: () => ({}),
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

    await fireEvent.press(getByTestId('inventory-add-item'));
    expect(mockPush).toHaveBeenCalledWith('/item/new');

    await fireEvent.press(getByTestId('inventory-logout'));
    await waitFor(() => expect(mockLogout).toHaveBeenCalled());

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

  it('mueve el lote a otra ubicación sin recalcular la caducidad', async () => {
    mockStore.items.set('i1', seedItem());
    mockSearchParams = { id: 'i1' };
    const { getByTestId } = await renderWithProviders(<ItemEditScreen />);

    await fireEvent.press(getByTestId('item-move'));
    await fireEvent.press(getByTestId('move-to-FREEZER'));

    await waitFor(() => expect(mockBack).toHaveBeenCalled());

    const item = mockStore.items.get('i1');
    expect(item).toMatchObject({
      location: 'FREEZER',
      expiresOn: '2026-07-01',
      expirySource: 'USER',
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
});

describe('ProductsScreen', () => {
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
});
