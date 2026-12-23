import { act, fireEvent, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { ApiError } from '@/src/core/network/apiError';
import type { Product } from '@/src/features/inventory/domain/types';
import type { BarcodeProductLookup } from '@/src/features/scanner/domain/barcode';
import ScannerScreen from '@/src/features/scanner/ui/ScannerScreen';
import { renderWithProviders } from '../test-utils/render';

const HOUSEHOLD_ID = '11111111-1111-4111-8111-111111111111';

const mockBack = jest.fn();
const mockReplace = jest.fn();
jest.mock('expo-router', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    useRouter: () => ({ back: mockBack, replace: mockReplace, push: jest.fn() }),
    Redirect: ({ href }: { href: string }) =>
      React.createElement(Text, { testID: 'redirect' }, href),
  };
});

const mockPermissionState: {
  permission: {
    granted: boolean;
    canAskAgain: boolean;
    status: string;
  } | null;
} = {
  permission: { granted: true, canAskAgain: true, status: 'granted' },
};
const mockRequestPermission = jest.fn(async () => ({
  granted: true,
  canAskAgain: true,
  status: 'granted',
}));
let mockCameraMountCount = 0;
let mockCameraUnmountCount = 0;
jest.mock('expo-camera', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  function MockCameraView(props: Record<string, unknown>) {
    React.useEffect(() => {
      mockCameraMountCount += 1;
      return () => {
        mockCameraUnmountCount += 1;
      };
    }, []);
    return React.createElement(View, props);
  }
  return {
    CameraView: MockCameraView,
    useCameraPermissions: () => [mockPermissionState.permission, mockRequestPermission],
  };
});

const mockListProducts = jest.fn((_householdId: string): Product[] => []);
const mockLookup = jest.fn(async (_code: string): Promise<BarcodeProductLookup> => {
  throw new Error('no configurado');
});
jest.mock('@/src/services', () => ({
  getInventoryStore: () => ({
    listProducts: (householdId: string) => mockListProducts(householdId),
  }),
  getBarcodeApi: () => ({ lookup: (code: string) => mockLookup(code) }),
}));

let mockSessionState: { activeHouseholdId: string | null } = {
  activeHouseholdId: HOUSEHOLD_ID,
};
jest.mock('@/src/features/auth/data/sessionStore', () => ({
  useSessionStore: (selector: (state: { activeHouseholdId: string | null }) => unknown) =>
    selector(mockSessionState),
}));

let mockOnline = true;
jest.mock('@/src/core/network/useIsOnline', () => ({
  useIsOnline: () => mockOnline,
}));

function product(overrides: Partial<Product> = {}): Product {
  return {
    id: 'p1',
    householdId: HOUSEHOLD_ID,
    catalogFoodId: null,
    name: 'Leche',
    barcode: '3017620422003',
    foodGroup: null,
    defaultUnit: 'L',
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

const REMOTE_PRODUCT: BarcodeProductLookup = {
  barcode: '8410000000000',
  name: 'Tomate frito',
  brand: 'Marca',
  defaultUnit: 'G',
  foodGroup: 'VERDURA',
  catalogFoodId: 'food-tomate',
};

describe('ScannerScreen: permisos y cámara', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPermissionState.permission = { granted: true, canAskAgain: true, status: 'granted' };
    mockOnline = true;
    mockSessionState = { activeHouseholdId: HOUSEHOLD_ID };
    mockListProducts.mockReturnValue([]);
    mockLookup.mockReset();
    mockCameraMountCount = 0;
    mockCameraUnmountCount = 0;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('pide permiso de cámara cuando se puede volver a preguntar', async () => {
    mockPermissionState.permission = { granted: false, canAskAgain: true, status: 'denied' };
    const { getByTestId, queryByTestId } = await renderWithProviders(<ScannerScreen />);

    expect(getByTestId('scanner-permission')).toBeTruthy();
    expect(queryByTestId('scanner-camera')).toBeNull();
    await fireEvent.press(getByTestId('scanner-grant-permission'));
    expect(mockRequestPermission).toHaveBeenCalledTimes(1);
  });

  it('cuando el permiso está denegado permanentemente abre los ajustes', async () => {
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    mockPermissionState.permission = { granted: false, canAskAgain: false, status: 'denied' };
    const { getByTestId, queryByTestId } = await renderWithProviders(<ScannerScreen />);

    expect(getByTestId('scanner-permission-denied')).toBeTruthy();
    expect(queryByTestId('scanner-camera')).toBeNull();
    await fireEvent.press(getByTestId('scanner-open-settings'));
    expect(openSettings).toHaveBeenCalledTimes(1);
  });

  it('muestra la cámara con los tipos EAN/UPC y desmonta CameraView al salir', async () => {
    const { getByTestId, unmount } = await renderWithProviders(<ScannerScreen />);

    const camera = getByTestId('scanner-camera');
    expect(camera.props.barcodeScannerSettings).toEqual({
      barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'],
    });
    expect(camera.props.facing).toBe('back');
    expect(mockCameraMountCount).toBe(1);

    await act(async () => {
      unmount();
    });
    expect(mockCameraUnmountCount).toBe(1);
  });

  it('gestiona un error de montaje de cámara y permite reintentar', async () => {
    const { getByTestId, queryByTestId } = await renderWithProviders(<ScannerScreen />);

    await fireEvent(getByTestId('scanner-camera'), 'mountError', {
      nativeEvent: { message: 'camera failed' },
    });
    expect(getByTestId('scanner-camera-error')).toBeTruthy();
    expect(queryByTestId('scanner-camera')).toBeNull();

    await fireEvent.press(getByTestId('scanner-retry-camera'));
    expect(getByTestId('scanner-camera')).toBeTruthy();
  });

  it('redirige al selector si no hay hogar activo', async () => {
    mockSessionState = { activeHouseholdId: null };
    const { getByTestId, queryByTestId } = await renderWithProviders(<ScannerScreen />);

    expect(getByTestId('redirect').props.children).toBe('/households');
    expect(queryByTestId('scanner-camera')).toBeNull();
  });
});

describe('ScannerScreen: flujo local → backend → manual', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPermissionState.permission = { granted: true, canAskAgain: true, status: 'granted' };
    mockOnline = true;
    mockSessionState = { activeHouseholdId: HOUSEHOLD_ID };
    mockListProducts.mockReturnValue([]);
    mockLookup.mockReset();
    mockCameraMountCount = 0;
    mockCameraUnmountCount = 0;
  });

  it('si el código ya existe en el hogar reutiliza el producto sin llamar al backend', async () => {
    mockListProducts.mockReturnValue([product()]);
    const { getByTestId, queryByTestId } = await renderWithProviders(<ScannerScreen />);

    await fireEvent(getByTestId('scanner-camera'), 'barcodeScanned', {
      type: 'ean13',
      data: ' 3017620422003 ',
    });

    expect(mockListProducts).toHaveBeenCalledWith(HOUSEHOLD_ID);
    expect(mockLookup).not.toHaveBeenCalled();
    expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/item/new',
      params: { productId: 'p1' },
    });
    expect(queryByTestId('scanner-camera')).toBeNull();
  });

  it('si no está local consulta al backend, bloquea el doble escaneo y precarga el producto nuevo', async () => {
    let resolveLookup!: (value: BarcodeProductLookup) => void;
    mockLookup.mockReturnValue(
      new Promise<BarcodeProductLookup>((resolve) => {
        resolveLookup = resolve;
      }),
    );
    const { getByTestId, queryByTestId } = await renderWithProviders(<ScannerScreen />);

    const camera = getByTestId('scanner-camera');
    void fireEvent(camera, 'barcodeScanned', { type: 'ean13', data: '8410000000000' });
    await waitFor(() => expect(mockLookup).toHaveBeenCalledTimes(1));
    void fireEvent(camera, 'barcodeScanned', { type: 'ean13', data: '8410000000000' });

    expect(mockLookup).toHaveBeenCalledTimes(1);
    expect(mockLookup).toHaveBeenCalledWith('8410000000000');
    await waitFor(() => expect(getByTestId('scanner-loading')).toBeTruthy());
    expect(queryByTestId('scanner-camera')).toBeNull();

    await act(async () => {
      resolveLookup(REMOTE_PRODUCT);
    });
    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith({
        pathname: '/item/new',
        params: {
          name: 'Tomate frito',
          barcode: '8410000000000',
          unit: 'G',
          catalogFoodId: 'food-tomate',
          foodGroup: 'VERDURA',
        },
      }),
    );
  });

  it('sin conexión avisa, no consulta al backend y abre el alta manual con el código', async () => {
    mockOnline = false;
    const { getByTestId } = await renderWithProviders(<ScannerScreen />);

    expect(getByTestId('scanner-offline-notice')).toBeTruthy();
    await fireEvent(getByTestId('scanner-camera'), 'barcodeScanned', {
      type: 'upc_a',
      data: '8410000000000',
    });

    expect(mockLookup).not.toHaveBeenCalled();
    expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/item/new',
      params: { barcode: '8410000000000', notice: 'offline' },
    });
  });

  it('si Open Food Facts no lo conoce abre el alta manual con aviso not_found', async () => {
    mockLookup.mockRejectedValue(new ApiError({ status: 404, code: 'barcode_not_found' }));
    const { getByTestId } = await renderWithProviders(<ScannerScreen />);

    await fireEvent(getByTestId('scanner-camera'), 'barcodeScanned', {
      type: 'ean13',
      data: '8410000000000',
    });

    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith({
        pathname: '/item/new',
        params: { barcode: '8410000000000', notice: 'not_found' },
      }),
    );
  });

  it('si el proveedor falla (503) abre el alta manual con aviso unavailable', async () => {
    mockLookup.mockRejectedValue(
      new ApiError({ status: 503, code: 'barcode_provider_unavailable' }),
    );
    const { getByTestId } = await renderWithProviders(<ScannerScreen />);

    await fireEvent(getByTestId('scanner-camera'), 'barcodeScanned', {
      type: 'ean8',
      data: '12345678',
    });

    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith({
        pathname: '/item/new',
        params: { barcode: '12345678', notice: 'unavailable' },
      }),
    );
  });

  it('un código inválido muestra error, bloquea sin consultar y permite volver a escanear', async () => {
    const { getByTestId, queryByTestId } = await renderWithProviders(<ScannerScreen />);

    await fireEvent(getByTestId('scanner-camera'), 'barcodeScanned', {
      type: 'ean13',
      data: '123',
    });

    expect(getByTestId('scanner-error')).toBeTruthy();
    expect(queryByTestId('scanner-camera')).toBeNull();
    expect(mockLookup).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();

    await fireEvent.press(getByTestId('scanner-rescan'));
    expect(getByTestId('scanner-camera')).toBeTruthy();
  });
});
