import { act, fireEvent, waitFor } from '@testing-library/react-native';

import { ApiError } from '@/src/core/network/apiError';
import type { Household } from '@/src/features/household/domain/household';
import type { StatsLocalSnapshot } from '@/src/features/stats/domain/types';
import { StatsScreen } from '@/src/features/stats/ui/StatsScreen';
import { renderWithProviders } from '../test-utils/render';

const HOUSEHOLD: Household = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Casa',
  currency: 'EUR',
  timezone: 'Europe/Madrid',
  role: 'ADMIN',
  createdAt: '2026-01-01T10:00:00.000Z',
  updatedAt: '2026-01-01T10:00:00.000Z',
};
const NOW = '2025-10-15T10:00:00.000Z';

function uuid(suffix: number): string {
  return `00000000-0000-4000-8000-${String(suffix).padStart(12, '0')}`;
}

const P_APPLE = uuid(1);
const P_BREAD = uuid(2);
const P_MYSTERY = uuid(3);
const S_MERCADONA = uuid(11);
const FOOD_FRUTA = uuid(101);
const R_OCT = uuid(201);
const R_PENDING = uuid(202);
const L_APPLE_UNIT = uuid(301);
const L_BREAD_KG = uuid(302);
const L_PENDING = uuid(303);
const I_APPLE = uuid(401);
const I_BREAD_G = uuid(402);
const I_BREAD_KG = uuid(403);
const I_DISH = uuid(404);
const I_MYSTERY = uuid(405);
const M_APPLE_CONSUME = uuid(501);
const M_APPLE_DISCARD = uuid(502);
const M_BREAD_CONSUME = uuid(503);
const M_BREAD_DISCARD = uuid(504);
const M_DISH_DISCARD = uuid(505);
const M_MYSTERY_CONSUME = uuid(506);
const M_MOVE = uuid(507);
const M_APPLE_SEPT = uuid(508);

function buildSnapshot(extraDiscard = false): StatsLocalSnapshot {
  return {
    householdId: HOUSEHOLD.id,
    timezone: HOUSEHOLD.timezone,
    receipts: [
      {
        id: R_OCT,
        householdId: HOUSEHOLD.id,
        storeId: S_MERCADONA,
        storeName: 'Mercadona',
        purchasedAt: '2025-10-05',
        localStatus: 'CONFIRMED',
      },
      {
        id: R_PENDING,
        householdId: HOUSEHOLD.id,
        storeId: S_MERCADONA,
        storeName: 'Mercadona',
        purchasedAt: '2025-10-06',
        localStatus: 'PENDING_REVIEW',
      },
    ],
    receiptLines: [
      {
        id: L_APPLE_UNIT,
        receiptId: R_OCT,
        matchedProductId: P_APPLE,
        newProductId: null,
        quantityMilli: 1000,
        unit: 'UNIT',
        unitPriceCents: 90,
        totalPriceCents: 90,
      },
      {
        id: L_BREAD_KG,
        receiptId: R_OCT,
        matchedProductId: P_BREAD,
        newProductId: null,
        quantityMilli: 1000,
        unit: 'KG',
        unitPriceCents: 180,
        totalPriceCents: 180,
      },
      {
        id: L_PENDING,
        receiptId: R_PENDING,
        matchedProductId: P_APPLE,
        newProductId: null,
        quantityMilli: 1000,
        unit: 'UNIT',
        unitPriceCents: 1,
        totalPriceCents: 1,
      },
    ],
    stores: [{ id: S_MERCADONA, householdId: HOUSEHOLD.id, name: 'Mercadona' }],
    products: [
      {
        id: P_APPLE,
        householdId: HOUSEHOLD.id,
        catalogFoodId: FOOD_FRUTA,
        name: 'Manzana',
        foodGroup: 'OTROS',
        deletedAt: null,
      },
      {
        id: P_BREAD,
        householdId: HOUSEHOLD.id,
        catalogFoodId: null,
        name: 'Pan',
        foodGroup: 'CEREAL',
        deletedAt: null,
      },
      {
        id: P_MYSTERY,
        householdId: HOUSEHOLD.id,
        catalogFoodId: null,
        name: 'Misterio',
        foodGroup: null,
        deletedAt: null,
      },
    ],
    foods: [{ id: FOOD_FRUTA, foodGroup: 'FRUTA' }],
    items: [
      { id: I_APPLE, productId: P_APPLE, unit: 'UNIT' },
      { id: I_BREAD_G, productId: P_BREAD, unit: 'G' },
      { id: I_BREAD_KG, productId: P_BREAD, unit: 'KG' },
      { id: I_DISH, productId: null, unit: 'UNIT' },
      { id: I_MYSTERY, productId: P_MYSTERY, unit: 'KG' },
    ],
    movements: [
      {
        id: M_APPLE_CONSUME,
        type: 'CONSUME',
        quantityDeltaMilli: -2000,
        itemId: I_APPLE,
        createdAt: '2025-10-10T12:00:00.000Z',
      },
      {
        id: M_APPLE_DISCARD,
        type: 'DISCARD',
        quantityDeltaMilli: -500,
        itemId: I_APPLE,
        createdAt: '2025-10-10T12:05:00.000Z',
      },
      {
        id: M_BREAD_CONSUME,
        type: 'CONSUME',
        quantityDeltaMilli: -250_000,
        itemId: I_BREAD_G,
        createdAt: '2025-10-11T12:00:00.000Z',
      },
      {
        id: M_BREAD_DISCARD,
        type: 'DISCARD',
        quantityDeltaMilli: -250,
        itemId: I_BREAD_KG,
        createdAt: '2025-10-11T12:05:00.000Z',
      },
      {
        id: M_DISH_DISCARD,
        type: 'DISCARD',
        quantityDeltaMilli: -1500,
        itemId: I_DISH,
        createdAt: '2025-10-12T12:00:00.000Z',
      },
      {
        id: M_MYSTERY_CONSUME,
        type: 'CONSUME',
        quantityDeltaMilli: -1000,
        itemId: I_MYSTERY,
        createdAt: '2025-10-12T12:05:00.000Z',
      },
      {
        id: M_MOVE,
        type: 'MOVE',
        quantityDeltaMilli: 1000,
        itemId: I_APPLE,
        createdAt: '2025-10-12T12:10:00.000Z',
      },
      {
        id: M_APPLE_SEPT,
        type: 'CONSUME',
        quantityDeltaMilli: -1000,
        itemId: I_APPLE,
        createdAt: '2025-09-20T12:00:00.000Z',
      },
      ...(extraDiscard
        ? [
            {
              id: uuid(509),
              type: 'DISCARD' as const,
              quantityDeltaMilli: -250_000,
              itemId: I_BREAD_G,
              createdAt: '2025-10-13T12:00:00.000Z',
            },
          ]
        : []),
    ],
  };
}

function emptySnapshot(): StatsLocalSnapshot {
  return {
    householdId: HOUSEHOLD.id,
    timezone: HOUSEHOLD.timezone,
    receipts: [],
    receiptLines: [],
    stores: [],
    products: [],
    foods: [],
    items: [],
    movements: [],
  };
}

const mockPush = jest.fn();
const mockBack = jest.fn();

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

const mockListCachedHouseholds = jest.fn();
jest.mock('@/src/features/household/data/householdRepository', () => ({
  listCachedHouseholds: () => mockListCachedHouseholds(),
}));

let mockSessionState: Record<string, unknown> = {};
jest.mock('@/src/features/auth/data/sessionStore', () => ({
  useSessionStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector(mockSessionState),
}));

let mockOnline = true;
jest.mock('@/src/core/network/useIsOnline', () => ({
  useIsOnline: () => mockOnline,
}));

const mockLocalListeners = new Set<(householdId: string) => void>();
jest.mock('@/src/features/inventory/data/localChangeNotifier', () => ({
  subscribeLocalDataChanges: (listener: (householdId: string) => void) => {
    mockLocalListeners.add(listener);
    return () => {
      mockLocalListeners.delete(listener);
    };
  },
}));

let mockSnapshot = buildSnapshot();
const mockLoadSnapshot = jest.fn((_householdId: string) => mockSnapshot);
const mockLocalRepository = {
  loadSnapshot: (householdId: string) => mockLoadSnapshot(householdId),
};
const mockRefreshCache = jest.fn<Promise<void>, [string]>(
  async (_householdId: string) => undefined,
);
const mockReceiptService = {
  refreshCache: mockRefreshCache,
};
const mockInventoryContext = { now: () => NOW };

jest.mock('@/src/services', () => ({
  getAppDatabase: () => ({}),
  getStatsLocalRepository: () => mockLocalRepository,
  getReceiptService: () => mockReceiptService,
  get inventoryContext() {
    return mockInventoryContext;
  },
}));

function notifyLocalChange(householdId: string) {
  for (const listener of [...mockLocalListeners]) {
    listener(householdId);
  }
}

beforeEach(() => {
  jest.clearAllMocks();
  mockSnapshot = buildSnapshot();
  mockOnline = true;
  mockLocalListeners.clear();
  mockSessionState = { activeHouseholdId: HOUSEHOLD.id };
  mockListCachedHouseholds.mockReturnValue([HOUSEHOLD]);
  mockLoadSnapshot.mockImplementation(() => mockSnapshot);
  mockRefreshCache.mockResolvedValue(undefined);
});

describe('StatsScreen: estadísticas de desperdicio offline-first', () => {
  it('muestra resumen, valores estimados, unidades, grupos, top y accesibilidad', async () => {
    const { getByTestId, getByText, queryByTestId } = await renderWithProviders(<StatsScreen />);

    await waitFor(() => expect(getByTestId('stats-summary-card')).toBeTruthy());
    await waitFor(() => expect(mockRefreshCache).toHaveBeenCalledWith(HOUSEHOLD.id));

    expect(getByTestId('stats-month-label').props.children).toBe('Octubre de 2025');
    expect(getByTestId('stats-consumed-movements').props.children).toBe('3');
    expect(getByTestId('stats-discarded-movements').props.children).toBe('3');
    expect(getByTestId('stats-consumed-value').props.children).toBe('2,25 €');
    expect(getByTestId('stats-discarded-value').props.children).toBe('0,90 €');
    expect(getByTestId('stats-waste-rate').props.children).toBe('28,57 %');

    expect(getByTestId('stats-unpriced-consumed').props.children).toBe(
      '1 movimiento consumido sin precio aplicable',
    );
    expect(getByTestId('stats-unpriced-discarded').props.children).toBe(
      '1 movimiento tirado sin precio aplicable',
    );

    expect(getByTestId('stats-unit-UNIT-consumed').props.children).toBe('Consumido: 2 ud');
    expect(getByTestId('stats-unit-UNIT-discarded').props.children).toBe('Tirado: 2 ud');
    expect(getByTestId('stats-unit-UNIT').props.accessibilityLabel).toBe(
      'ud: consumido 2 ud, tirado 2 ud',
    );
    expect(getByTestId('stats-unit-G-consumed').props.children).toBe('Consumido: 250 g');
    expect(getByTestId('stats-unit-KG-consumed').props.children).toBe('Consumido: 1 kg');
    expect(getByTestId('stats-unit-KG-discarded').props.children).toBe('Tirado: 0,25 kg');
    expect(queryByTestId('stats-unit-ML')).toBeNull();

    expect(getByTestId('stats-group-FRUTA-label').props.children).toBe('Fruta');
    expect(getByTestId('stats-group-FRUTA-consumed').props.children).toBe(
      'Consumido: 1 mov · 1,80 €',
    );
    expect(getByTestId('stats-group-FRUTA-discarded').props.children).toBe(
      'Tirado: 1 mov · 0,45 €',
    );
    expect(getByTestId('stats-group-CEREAL-label').props.children).toBe('Cereal');
    expect(getByTestId('stats-group-PLATO_PREPARADO-label').props.children).toBe('Plato preparado');
    expect(getByTestId('stats-group-SIN_CLASIFICAR-label').props.children).toBe('Sin clasificar');
    const fruitBar = getByTestId('stats-group-bar-FRUTA');
    expect(fruitBar.props.accessibilityRole).toBe('progressbar');
    expect(fruitBar.props.accessibilityLabel).toBe(
      'Fruta: consumido 1 movimientos y 1,80 €, tirado 1 movimientos y 0,45 €',
    );
    expect(fruitBar.props.accessibilityValue).toEqual({ min: 0, max: 100, now: 71 });

    expect(getByTestId('stats-top-name-0').props.children).toBe('Manzana');
    expect(getByTestId('stats-top-meta-0').props.children).toBe('Fruta · 0,5 ud');
    expect(getByTestId('stats-top-value-0').props.children).toBe('0,45 €');
    expect(getByTestId('stats-top-0').props.accessibilityLabel).toBe(
      'Manzana, Fruta · 0,5 ud, 0,45 €',
    );
    expect(getByTestId('stats-top-name-1').props.children).toBe('Pan');
    expect(getByTestId('stats-top-value-1').props.children).toBe('0,45 €');
    expect(getByTestId('stats-top-name-2').props.children).toBe('Plato preparado');
    expect(getByTestId('stats-top-meta-2').props.children).toBe('Plato preparado · 1,5 ud');
    expect(getByTestId('stats-top-value-2').props.children).toBe('Sin precio');

    const note = getByTestId('stats-estimated-note');
    expect(note.props.accessibilityLiveRegion).toBe('polite');
    expect(
      getByText(/Valor estimado con el último precio confirmado del propio hogar/),
    ).toBeTruthy();

    expect(getByTestId('stats-back').props.accessibilityLabel).toBe('Volver');
    await fireEvent.press(getByTestId('stats-back'));
    expect(mockBack).toHaveBeenCalled();
  });

  it('cambia de mes, deshabilita meses futuros y calcula el periodo seleccionado', async () => {
    const { getByTestId } = await renderWithProviders(<StatsScreen />);
    await waitFor(() => expect(getByTestId('stats-summary-card')).toBeTruthy());

    await fireEvent.press(getByTestId('stats-prev-month'));
    expect(getByTestId('stats-month-label').props.children).toBe('Septiembre de 2025');
    expect(getByTestId('stats-consumed-movements').props.children).toBe('1');
    expect(getByTestId('stats-discarded-movements').props.children).toBe('0');
    expect(getByTestId('stats-consumed-value').props.children).toBe('0,00 €');
    expect(getByTestId('stats-waste-rate').props.children).toBe('—');
    expect(getByTestId('stats-top-empty')).toBeTruthy();

    await fireEvent.press(getByTestId('stats-next-month'));
    expect(getByTestId('stats-month-label').props.children).toBe('Octubre de 2025');

    await fireEvent.press(getByTestId('stats-next-month'));
    expect(getByTestId('stats-month-label').props.children).toBe('Octubre de 2025');
  });

  it('recalcula en local al consumir o descartar sin red', async () => {
    mockOnline = false;
    const { getByTestId } = await renderWithProviders(<StatsScreen />);
    await waitFor(() => expect(getByTestId('stats-summary-card')).toBeTruthy());
    expect(getByTestId('stats-discarded-movements').props.children).toBe('3');
    expect(getByTestId('stats-discarded-value').props.children).toBe('0,90 €');

    mockSnapshot = buildSnapshot(true);
    await act(async () => {
      notifyLocalChange(HOUSEHOLD.id);
    });

    await waitFor(() =>
      expect(getByTestId('stats-discarded-movements').props.children).toBe('4'),
    );
    expect(getByTestId('stats-discarded-value').props.children).toBe('1,35 €');
    expect(mockRefreshCache).not.toHaveBeenCalled();
  });

  it('muestra carga al refrescar sin datos locales y después el estado vacío', async () => {
    mockSnapshot = emptySnapshot();
    let resolveRefresh!: () => void;
    mockRefreshCache.mockReturnValue(
      new Promise<void>((resolve) => {
        resolveRefresh = resolve;
      }),
    );

    const { getByTestId } = await renderWithProviders(<StatsScreen />);
    await waitFor(() => expect(mockRefreshCache).toHaveBeenCalled());
    expect(getByTestId('stats-loading')).toBeTruthy();

    await act(async () => {
      resolveRefresh();
    });
    await waitFor(() => expect(getByTestId('stats-empty')).toBeTruthy());
    expect(getByTestId('stats-consumed-movements').props.children).toBe('0');
    expect(getByTestId('stats-discarded-movements').props.children).toBe('0');
    expect(getByTestId('stats-consumed-value').props.children).toBe('0,00 €');
    expect(getByTestId('stats-discarded-value').props.children).toBe('0,00 €');
    expect(getByTestId('stats-waste-rate').props.children).toBe('—');
    expect(getByTestId('stats-groups-empty')).toBeTruthy();
    expect(getByTestId('stats-top-empty')).toBeTruthy();
  });

  it('en modo avión muestra las estadísticas locales con aviso y sin refrescar', async () => {
    mockOnline = false;
    const { getByTestId } = await renderWithProviders(<StatsScreen />);

    await waitFor(() => expect(getByTestId('stats-summary-card')).toBeTruthy());
    const offline = getByTestId('stats-offline-notice');
    expect(offline).toBeTruthy();
    expect(offline.props.accessibilityLiveRegion).toBe('polite');
    expect(getByTestId('stats-consumed-movements').props.children).toBe('3');
    expect(mockRefreshCache).not.toHaveBeenCalled();
  });

  it('muestra error de lectura local y permite reintentar', async () => {
    mockLoadSnapshot.mockImplementation(() => {
      throw new Error('sqlite caída');
    });
    mockOnline = false;
    const { getByTestId, getByText } = await renderWithProviders(<StatsScreen />);

    await waitFor(() => expect(getByTestId('stats-data-error')).toBeTruthy());
    expect(getByTestId('stats-data-error').props.accessibilityRole).toBe('alert');
    expect(getByText(/No se pudieron leer las estadísticas guardadas/)).toBeTruthy();

    mockLoadSnapshot.mockImplementation(() => mockSnapshot);
    await fireEvent.press(getByTestId('stats-data-retry'));
    await waitFor(() => expect(getByTestId('stats-summary-card')).toBeTruthy());
  });

  it('muestra error de refresco sin datos, reintenta y permite deslizar para actualizar', async () => {
    mockSnapshot = emptySnapshot();
    mockRefreshCache.mockRejectedValueOnce(new ApiError({ status: null, code: 'network' }));
    const { getByTestId, getByText, queryByTestId } = await renderWithProviders(<StatsScreen />);

    await waitFor(() => expect(getByTestId('stats-error')).toBeTruthy());
    expect(getByText('No hay conexión con el servidor.')).toBeTruthy();

    mockRefreshCache.mockResolvedValue(undefined);
    await fireEvent.press(getByTestId('stats-retry'));
    await waitFor(() => expect(queryByTestId('stats-error')).toBeNull());
    await waitFor(() => expect(getByTestId('stats-empty')).toBeTruthy());
    expect(mockRefreshCache).toHaveBeenCalledTimes(2);

    const scroll = getByTestId('stats-scroll');
    await act(async () => {
      scroll.props.refreshControl.props.onRefresh();
    });
    await waitFor(() => expect(mockRefreshCache).toHaveBeenCalledTimes(3));
  });

  it('muestra error de refresco conservando las estadísticas locales y reintenta', async () => {
    mockRefreshCache.mockRejectedValueOnce(new ApiError({ status: null, code: 'network' }));
    const { getByTestId, getByText, queryByTestId } = await renderWithProviders(<StatsScreen />);

    await waitFor(() => expect(getByTestId('stats-error')).toBeTruthy());
    expect(getByTestId('stats-summary-card')).toBeTruthy();
    expect(getByText('No hay conexión con el servidor.')).toBeTruthy();

    mockRefreshCache.mockResolvedValue(undefined);
    await fireEvent.press(getByTestId('stats-retry'));
    await waitFor(() => expect(queryByTestId('stats-error')).toBeNull());
    expect(mockRefreshCache).toHaveBeenCalledTimes(2);
  });

  it('redirige a hogares si no hay hogar activo', async () => {
    mockSessionState = { activeHouseholdId: null };
    const { getByTestId } = await renderWithProviders(<StatsScreen />);
    expect(getByTestId('redirect').props.children).toBe('/households');
  });
});
