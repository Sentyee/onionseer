import { act, fireEvent, waitFor } from '@testing-library/react-native';

import { ApiError } from '@/src/core/network/apiError';
import type { Household } from '@/src/features/household/domain/household';
import type { PricesLocalSnapshot } from '@/src/features/prices/domain/types';
import { PriceDetailScreen } from '@/src/features/prices/ui/PriceDetailScreen';
import { PricesScreen } from '@/src/features/prices/ui/PricesScreen';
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
const P_MILK = uuid(3);
const P_UNKNOWN = uuid(4);
const S_MERCADONA = uuid(11);
const S_LIDL = uuid(12);
const R_APPLE_MERC = uuid(101);
const R_APPLE_LIDL = uuid(102);
const R_APPLE_SEP = uuid(103);
const R_BREAD_LIDL = uuid(104);
const R_PENDING = uuid(105);
const L_APPLE_MERC = uuid(201);
const L_APPLE_LIDL = uuid(202);
const L_APPLE_SEP = uuid(203);
const L_BREAD_LIDL = uuid(204);
const L_PENDING = uuid(205);

function buildSnapshot(options: { lidlAppleTotalCents?: number } = {}): PricesLocalSnapshot {
  const lidlTotal = options.lidlAppleTotalCents ?? 240;
  return {
    householdId: HOUSEHOLD.id,
    timezone: HOUSEHOLD.timezone,
    receipts: [
      {
        id: R_APPLE_MERC,
        householdId: HOUSEHOLD.id,
        storeId: S_MERCADONA,
        storeName: 'Mercadona',
        purchasedAt: '2025-10-02',
        localStatus: 'CONFIRMED',
      },
      {
        id: R_APPLE_LIDL,
        householdId: HOUSEHOLD.id,
        storeId: S_LIDL,
        storeName: 'Lidl',
        purchasedAt: '2025-10-03',
        localStatus: 'CONFIRMED',
      },
      {
        id: R_APPLE_SEP,
        householdId: HOUSEHOLD.id,
        storeId: S_MERCADONA,
        storeName: 'Mercadona',
        purchasedAt: '2025-09-20',
        localStatus: 'CONFIRMED',
      },
      {
        id: R_BREAD_LIDL,
        householdId: HOUSEHOLD.id,
        storeId: S_LIDL,
        storeName: 'Lidl',
        purchasedAt: '2025-10-04',
        localStatus: 'CONFIRMED',
      },
      {
        id: R_PENDING,
        householdId: HOUSEHOLD.id,
        storeId: S_LIDL,
        storeName: 'Lidl',
        purchasedAt: '2025-10-10',
        localStatus: 'PENDING_REVIEW',
      },
    ],
    receiptLines: [
      {
        id: L_APPLE_MERC,
        receiptId: R_APPLE_MERC,
        matchedProductId: P_APPLE,
        newProductId: null,
        quantityMilli: 500_000,
        unit: 'G',
        unitPriceCents: 300,
        totalPriceCents: 150,
      },
      {
        id: L_APPLE_LIDL,
        receiptId: R_APPLE_LIDL,
        matchedProductId: P_APPLE,
        newProductId: null,
        quantityMilli: 1000,
        unit: 'KG',
        unitPriceCents: lidlTotal,
        totalPriceCents: lidlTotal,
      },
      {
        id: L_APPLE_SEP,
        receiptId: R_APPLE_SEP,
        matchedProductId: P_APPLE,
        newProductId: null,
        quantityMilli: 1000,
        unit: 'KG',
        unitPriceCents: 280,
        totalPriceCents: 280,
      },
      {
        id: L_BREAD_LIDL,
        receiptId: R_BREAD_LIDL,
        matchedProductId: P_BREAD,
        newProductId: null,
        quantityMilli: 1000,
        unit: 'UNIT',
        unitPriceCents: 180,
        totalPriceCents: 180,
      },
      {
        id: L_PENDING,
        receiptId: R_PENDING,
        matchedProductId: P_APPLE,
        newProductId: null,
        quantityMilli: 1000,
        unit: 'KG',
        unitPriceCents: 999,
        totalPriceCents: 999,
      },
    ],
    stores: [
      { id: S_MERCADONA, householdId: HOUSEHOLD.id, name: 'Mercadona' },
      { id: S_LIDL, householdId: HOUSEHOLD.id, name: 'Lidl' },
    ],
    products: [
      {
        id: P_APPLE,
        householdId: HOUSEHOLD.id,
        catalogFoodId: 'food-fruta',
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
        deletedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: P_MILK,
        householdId: HOUSEHOLD.id,
        catalogFoodId: null,
        name: 'Leche',
        foodGroup: 'LACTEO',
        deletedAt: null,
      },
    ],
    foods: [{ id: 'food-fruta', foodGroup: 'FRUTA' }],
  };
}

const mockPush = jest.fn();
const mockBack = jest.fn();
let mockRouteParams: Record<string, string | string[]> = {};

jest.mock('expo-router', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    useRouter: () => ({ push: mockPush, replace: jest.fn(), back: mockBack }),
    useLocalSearchParams: () => mockRouteParams,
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
  getPricesLocalRepository: () => mockLocalRepository,
  getReceiptService: () => mockReceiptService,
  get inventoryContext() {
    return mockInventoryContext;
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockSnapshot = buildSnapshot();
  mockOnline = true;
  mockRouteParams = {};
  mockSessionState = { activeHouseholdId: HOUSEHOLD.id };
  mockListCachedHouseholds.mockReturnValue([HOUSEHOLD]);
  mockLoadSnapshot.mockImplementation(() => mockSnapshot);
  mockRefreshCache.mockResolvedValue(undefined);
});

describe('PricesScreen: gasto mensual y productos', () => {
  it('muestra gasto por tienda y grupo, productos, búsqueda, navegación de mes y detalle', async () => {
    const { getByTestId, getByText, queryByTestId } = await renderWithProviders(<PricesScreen />);

    await waitFor(() => expect(getByTestId('prices-spending-card')).toBeTruthy());
    await waitFor(() => expect(mockRefreshCache).toHaveBeenCalledWith(HOUSEHOLD.id));

    expect(getByTestId('prices-month-label').props.children).toBe('Octubre de 2025');
    expect(getByTestId('prices-total').props.children).toBe('5,70 €');
    expect(getByTestId('prices-line-count').props.children).toBe('3 líneas confirmadas');

    expect(getByTestId(`prices-store-${S_LIDL}-label`).props.children).toBe('Lidl');
    expect(getByTestId(`prices-store-${S_LIDL}-amount`).props.children).toBe('4,20 €');
    expect(getByTestId(`prices-store-bar-${S_LIDL}`).props.accessibilityLabel).toBe(
      'Lidl: 4,20 €, 74 % del total',
    );
    expect(getByTestId(`prices-store-${S_MERCADONA}-amount`).props.children).toBe('1,50 €');
    expect(getByTestId(`prices-store-bar-${S_MERCADONA}`).props.accessibilityLabel).toBe(
      'Mercadona: 1,50 €, 26 % del total',
    );

    expect(getByTestId('prices-group-FRUTA-label').props.children).toBe('Fruta');
    expect(getByTestId('prices-group-FRUTA-amount').props.children).toBe('3,90 €');
    expect(getByTestId('prices-group-CEREAL-label').props.children).toBe('Cereal');
    expect(getByTestId('prices-group-CEREAL-amount').props.children).toBe('1,80 €');
    expect(getByTestId('prices-spending-note')).toBeTruthy();

    expect(getByTestId(`prices-product-name-${P_APPLE}`).props.children).toBe('Manzana');
    expect(getByTestId(`prices-product-meta-${P_APPLE}`).props.children).toBe(
      'Último: 2,40 €/kg · 3 oct 2025',
    );
    expect(getByTestId(`prices-product-${P_APPLE}`).props.accessibilityLabel).toBe(
      'Manzana, Fruta, Último: 2,40 €/kg · 3 oct 2025',
    );
    expect(getByTestId(`prices-product-meta-${P_BREAD}`).props.children).toBe(
      'Último: 1,80 €/ud · 4 oct 2025',
    );
    expect(getByTestId(`prices-product-${P_BREAD}`).props.accessibilityLabel).toBe(
      'Pan, Cereal, Último: 1,80 €/ud · 4 oct 2025',
    );
    expect(queryByTestId(`prices-product-${P_MILK}`)).toBeNull();

    await fireEvent.press(getByTestId(`prices-product-${P_APPLE}`));
    expect(mockPush).toHaveBeenCalledWith(`/prices/${P_APPLE}`);

    await fireEvent.changeText(getByTestId('prices-search'), 'pan');
    expect(queryByTestId(`prices-product-${P_APPLE}`)).toBeNull();
    expect(getByTestId(`prices-product-${P_BREAD}`)).toBeTruthy();

    await fireEvent.changeText(getByTestId('prices-search'), 'inexistente');
    expect(getByTestId('prices-products-empty-search')).toBeTruthy();

    await fireEvent.press(getByTestId('prices-prev-month'));
    expect(getByTestId('prices-month-label').props.children).toBe('Septiembre de 2025');
    expect(getByTestId('prices-total').props.children).toBe('2,80 €');
    expect(getByTestId('prices-line-count').props.children).toBe('1 línea confirmada');
    expect(getByTestId(`prices-store-${S_MERCADONA}-amount`).props.children).toBe('2,80 €');
    expect(queryByTestId(`prices-store-${S_LIDL}`)).toBeNull();
    expect(queryByTestId('prices-group-CEREAL')).toBeNull();

    await fireEvent.press(getByTestId('prices-next-month'));
    expect(getByTestId('prices-month-label').props.children).toBe('Octubre de 2025');

    await fireEvent.press(getByTestId('prices-next-month'));
    expect(getByTestId('prices-month-label').props.children).toBe('Octubre de 2025');

    await fireEvent.press(getByTestId('prices-back'));
    expect(mockBack).toHaveBeenCalled();
    expect(getByText('Precios')).toBeTruthy();
  });

  it('muestra carga mientras refresca sin datos locales', async () => {
    mockSnapshot = { ...buildSnapshot(), receipts: [], receiptLines: [] };
    let resolveRefresh!: () => void;
    mockRefreshCache.mockReturnValue(
      new Promise<void>((resolve) => {
        resolveRefresh = resolve;
      }),
    );

    const { getByTestId, queryByTestId } = await renderWithProviders(<PricesScreen />);

    await waitFor(() => expect(mockRefreshCache).toHaveBeenCalled());
    expect(getByTestId('prices-loading')).toBeTruthy();

    await act(async () => {
      resolveRefresh();
    });
    await waitFor(() => expect(getByTestId('prices-empty')).toBeTruthy());
    expect(queryByTestId('prices-loading')).toBeNull();
  });

  it('en modo avión muestra los precios locales con aviso y sin refrescar', async () => {
    mockOnline = false;
    const { getByTestId } = await renderWithProviders(<PricesScreen />);

    await waitFor(() => expect(getByTestId('prices-spending-card')).toBeTruthy());
    expect(getByTestId('prices-offline-notice')).toBeTruthy();
    expect(getByTestId('prices-total').props.children).toBe('5,70 €');
    expect(mockRefreshCache).not.toHaveBeenCalled();
  });

  it('muestra estados vacíos ignorando tickets no confirmados', async () => {
    const base = buildSnapshot();
    mockSnapshot = {
      ...base,
      receipts: base.receipts.filter((receipt) => receipt.localStatus !== 'CONFIRMED'),
      receiptLines: [],
    };
    mockOnline = false;
    const { getByTestId, queryByTestId } = await renderWithProviders(<PricesScreen />);

    await waitFor(() => expect(getByTestId('prices-month-empty')).toBeTruthy());
    expect(getByTestId('prices-total').props.children).toBe('0,00 €');
    expect(getByTestId('prices-line-count').props.children).toBe('0 líneas confirmadas');
    expect(getByTestId('prices-empty')).toBeTruthy();
    expect(queryByTestId('prices-search')).toBeNull();
  });

  it('muestra error de lectura local y permite reintentar', async () => {
    mockLoadSnapshot.mockImplementation(() => {
      throw new Error('sqlite caída');
    });
    mockOnline = false;
    const { getByTestId, getByText } = await renderWithProviders(<PricesScreen />);

    await waitFor(() => expect(getByTestId('prices-data-error')).toBeTruthy());
    expect(getByText(/No se pudieron leer los precios guardados/)).toBeTruthy();

    mockLoadSnapshot.mockImplementation(() => mockSnapshot);
    await fireEvent.press(getByTestId('prices-data-retry'));
    await waitFor(() => expect(getByTestId('prices-spending-card')).toBeTruthy());
  });

  it('muestra error de refresco, conserva contenido local y permite reintentar o deslizar', async () => {
    mockRefreshCache.mockRejectedValueOnce(new ApiError({ status: null, code: 'network' }));
    const { getByTestId, getByText, queryByTestId } = await renderWithProviders(<PricesScreen />);

    await waitFor(() => expect(getByTestId('prices-error')).toBeTruthy());
    expect(getByTestId('prices-spending-card')).toBeTruthy();
    expect(getByText('No hay conexión con el servidor.')).toBeTruthy();

    mockRefreshCache.mockResolvedValue(undefined);
    await fireEvent.press(getByTestId('prices-retry'));
    await waitFor(() => expect(queryByTestId('prices-error')).toBeNull());
    expect(mockRefreshCache).toHaveBeenCalledTimes(2);

    const scroll = getByTestId('prices-scroll');
    await act(async () => {
      scroll.props.refreshControl.props.onRefresh();
    });
    await waitFor(() => expect(mockRefreshCache).toHaveBeenCalledTimes(3));
  });

  it('redirige a hogares si no hay hogar activo', async () => {
    mockSessionState = { activeHouseholdId: null };
    const { getByTestId } = await renderWithProviders(<PricesScreen />);
    expect(getByTestId('redirect').props.children).toBe('/households');
  });
});

describe('PriceDetailScreen: comparador e historial', () => {
  it('compara dos tiendas con formatos distintos, marca la más barata y muestra el historial', async () => {
    mockRouteParams = { productId: P_APPLE };
    const { getByTestId, getByText } = await renderWithProviders(<PriceDetailScreen />);

    await waitFor(() => expect(getByTestId('prices-comparison-title')).toBeTruthy());
    await waitFor(() => expect(mockRefreshCache).toHaveBeenCalledWith(HOUSEHOLD.id));

    expect(getByText('Manzana')).toBeTruthy();
    expect(getByText('Fruta')).toBeTruthy();
    expect(getByTestId('prices-comparison-heading-KG').props.children).toBe('Precio por kg');

    const lidl = `prices-comparison-store-KG-${S_LIDL}`;
    const mercadona = `prices-comparison-store-KG-${S_MERCADONA}`;
    expect(getByTestId(`${lidl}-name`).props.children).toBe('Lidl');
    expect(getByTestId(`${lidl}-rank-label`).props.children).toBe('Más barata');
    expect(getByTestId(`${lidl}-latest`).props.children).toBe('Último: 2,40 €/kg');
    expect(getByTestId(`${lidl}-average`).props.children).toBe('Media: 2,40 €/kg');
    expect(getByTestId(`${lidl}-unit-price`).props.children).toBe('Precio unitario: 2,40 €');
    expect(getByTestId(`${lidl}-date`).props.children).toBe('Última fecha: 3 oct 2025');
    expect(getByTestId(`${lidl}-count`).props.children).toBe('1 observación');

    expect(getByTestId(`${mercadona}-name`).props.children).toBe('Mercadona');
    expect(getByTestId(`${mercadona}-rank-label`).props.children).toBe('Más cara');
    expect(getByTestId(`${mercadona}-latest`).props.children).toBe('Último: 3,00 €/kg');
    expect(getByTestId(`${mercadona}-average`).props.children).toBe('Media: 2,90 €/kg');
    expect(getByTestId(`${mercadona}-unit-price`).props.children).toBe('Precio unitario: 3,00 €');
    expect(getByTestId(`${mercadona}-date`).props.children).toBe('Última fecha: 2 oct 2025');
    expect(getByTestId(`${mercadona}-count`).props.children).toBe('2 observaciones');

    expect(getByTestId('prices-history-title')).toBeTruthy();
    expect(getByTestId(`prices-history-${L_APPLE_LIDL}-store`).props.children).toBe('Lidl');
    expect(getByTestId(`prices-history-${L_APPLE_LIDL}-date`).props.children).toBe('3 oct 2025');
    expect(getByTestId(`prices-history-${L_APPLE_LIDL}-normalized`).props.children).toBe(
      '2,40 €/kg',
    );
    expect(getByTestId(`prices-history-${L_APPLE_LIDL}-unit-price`).props.children).toBe(
      'Precio unitario: 2,40 €',
    );
    expect(getByTestId(`prices-history-${L_APPLE_SEP}-normalized`).props.children).toBe(
      '2,80 €/kg',
    );

    await fireEvent.press(getByTestId('prices-detail-back'));
    expect(mockBack).toHaveBeenCalled();
  });

  it('marca todas las tiendas empatadas como más baratas', async () => {
    mockSnapshot = buildSnapshot({ lidlAppleTotalCents: 300 });
    mockRouteParams = { productId: P_APPLE };
    const { getByTestId } = await renderWithProviders(<PriceDetailScreen />);

    await waitFor(() => expect(getByTestId('prices-comparison-title')).toBeTruthy());
    expect(getByTestId(`prices-comparison-store-KG-${S_LIDL}-rank-label`).props.children).toBe(
      'Más barata',
    );
    expect(getByTestId(`prices-comparison-store-KG-${S_MERCADONA}-rank-label`).props.children).toBe(
      'Más barata',
    );
  });

  it('muestra «Solo una tienda» cuando no hay comparación', async () => {
    mockRouteParams = { productId: P_BREAD };
    const { getByTestId } = await renderWithProviders(<PriceDetailScreen />);

    await waitFor(() => expect(getByTestId('prices-comparison-title')).toBeTruthy());
    expect(getByTestId('prices-comparison-heading-UNIT').props.children).toBe('Precio por ud');
    expect(getByTestId(`prices-comparison-store-UNIT-${S_LIDL}-rank-label`).props.children).toBe(
      'Solo una tienda',
    );
    expect(getByTestId(`prices-comparison-store-UNIT-${S_LIDL}-latest`).props.children).toBe(
      'Último: 1,80 €/ud',
    );
    expect(getByTestId(`prices-history-${L_BREAD_LIDL}-normalized`).props.children).toBe(
      '1,80 €/ud',
    );
  });

  it('muestra estados vacíos para producto sin observaciones o inexistente', async () => {
    mockOnline = false;
    mockRouteParams = { productId: P_MILK };
    const empty = await renderWithProviders(<PriceDetailScreen />);
    await waitFor(() => expect(empty.getByTestId('prices-detail-empty')).toBeTruthy());

    mockRouteParams = { productId: P_UNKNOWN };
    const missing = await renderWithProviders(<PriceDetailScreen />);
    await waitFor(() => expect(missing.getByTestId('prices-detail-not-found')).toBeTruthy());
  });

  it('en modo avión muestra datos locales con aviso y sin refrescar', async () => {
    mockOnline = false;
    mockRouteParams = { productId: P_APPLE };
    const { getByTestId } = await renderWithProviders(<PriceDetailScreen />);

    await waitFor(() => expect(getByTestId('prices-comparison-title')).toBeTruthy());
    expect(getByTestId('prices-detail-offline-notice')).toBeTruthy();
    expect(mockRefreshCache).not.toHaveBeenCalled();
  });

  it('muestra error local y de refresco con reintento sin perder el contenido', async () => {
    mockLoadSnapshot.mockImplementation(() => {
      throw new Error('sqlite caída');
    });
    mockOnline = false;
    mockRouteParams = { productId: P_APPLE };
    const first = await renderWithProviders(<PriceDetailScreen />);

    await waitFor(() => expect(first.getByTestId('prices-detail-data-error')).toBeTruthy());
    mockLoadSnapshot.mockImplementation(() => mockSnapshot);
    await fireEvent.press(first.getByTestId('prices-detail-data-retry'));
    await waitFor(() => expect(first.getByTestId('prices-comparison-title')).toBeTruthy());

    mockOnline = true;
    mockRefreshCache.mockRejectedValueOnce(new ApiError({ status: null, code: 'network' }));
    const second = await renderWithProviders(<PriceDetailScreen />);
    await waitFor(() => expect(second.getByTestId('prices-detail-error')).toBeTruthy());
    expect(second.getByTestId('prices-comparison-title')).toBeTruthy();

    mockRefreshCache.mockResolvedValue(undefined);
    await fireEvent.press(second.getByTestId('prices-detail-retry'));
    await waitFor(() => expect(second.queryByTestId('prices-detail-error')).toBeNull());
  });
});
