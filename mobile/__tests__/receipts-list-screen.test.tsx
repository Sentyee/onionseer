import { act, fireEvent, waitFor } from '@testing-library/react-native';

import { ApiError } from '@/src/core/network/apiError';
import type { ReceiptApi } from '@/src/features/receipts/data/receiptsApi';
import { ReceiptService } from '@/src/features/receipts/data/receiptService';
import type { ReceiptDetailDto, ReceiptPageDto } from '@/src/features/receipts/domain/receiptApi';
import type { Receipt, ReceiptLine } from '@/src/features/receipts/domain/types';
import ReceiptListScreen from '@/src/features/receipts/ui/ReceiptListScreen';
import { MemoryReceiptRepository } from '../test-utils/memoryReceiptRepository';
import { renderWithProviders } from '../test-utils/render';

const HOUSEHOLD_ID = '11111111-1111-4111-8111-111111111111';
const NOW = '2026-12-03T10:00:00.000Z';
const HOUSEHOLD = {
  id: HOUSEHOLD_ID,
  name: 'Casa',
  currency: 'EUR',
  timezone: 'Europe/Madrid',
  role: 'ADMIN' as const,
  createdAt: '2026-01-01T10:00:00.000Z',
  updatedAt: '2026-01-01T10:00:00.000Z',
};

const mockBack = jest.fn();
const mockPush = jest.fn();
const mockReplace = jest.fn();
jest.mock('expo-router', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    useRouter: () => ({ back: mockBack, push: mockPush, replace: mockReplace }),
    useFocusEffect: (callback: () => void) => {
      React.useEffect(callback, [callback]);
    },
    Redirect: ({ href }: { href: string }) =>
      React.createElement(Text, { testID: 'redirect' }, href),
  };
});

const mockRepo = new MemoryReceiptRepository();
let mockService: ReceiptService;
let mockApi: jest.Mocked<ReceiptApi>;

jest.mock('@/src/services', () => ({
  getAppDatabase: () => ({}),
  getReceiptRepository: () => mockRepo,
  getReceiptService: () => mockService,
}));

const mockListCachedHouseholds = jest.fn();
jest.mock('@/src/features/household/data/householdRepository', () => ({
  listCachedHouseholds: () => mockListCachedHouseholds(),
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

function receipt(overrides: Partial<Receipt> = {}): Receipt {
  return {
    id: 'r1',
    householdId: HOUSEHOLD_ID,
    storeId: 's1',
    storeName: 'Carrefour',
    purchasedAt: '2026-12-02',
    totalCents: 893,
    rawOcrText: 'ticket',
    localStatus: 'PENDING_REVIEW',
    serverStatus: 'PENDING_REVIEW',
    parserKey: 'CARREFOUR',
    errorReason: null,
    localDirty: false,
    pendingConfirmation: false,
    createdAt: NOW,
    updatedAt: NOW,
    confirmedAt: null,
    ...overrides,
  };
}

function summary(id = 'r1', overrides: Partial<ReceiptPageDto['content'][number]> = {}) {
  return {
    id,
    storeId: 's1',
    storeName: 'Carrefour',
    purchasedAt: '2026-12-02',
    totalCents: 893,
    status: 'PENDING_REVIEW' as const,
    parserKey: 'CARREFOUR',
    createdAt: NOW,
    updatedAt: NOW,
    confirmedAt: null,
    ...overrides,
  };
}

function detail(id = 'r1', overrides: Partial<ReceiptDetailDto> = {}): ReceiptDetailDto {
  return {
    id,
    storeId: 's1',
    storeName: 'Carrefour',
    purchasedAt: '2026-12-02',
    totalCents: 893,
    rawOcrText: 'ticket',
    status: 'PENDING_REVIEW',
    parserKey: 'CARREFOUR',
    uploadedBy: 'u1',
    confirmedBy: null,
    createdAt: NOW,
    updatedAt: NOW,
    confirmedAt: null,
    lines: [],
    ...overrides,
  };
}

function page(content: ReceiptPageDto['content'], totalPages = 1, pageNumber = 0): ReceiptPageDto {
  return {
    content,
    page: pageNumber,
    size: 100,
    totalElements: content.length,
    totalPages,
  };
}

function makeApi(): jest.Mocked<ReceiptApi> {
  return {
    createReceipt: jest.fn(),
    listReceipts: jest.fn(async () => page([])),
    getReceipt: jest.fn(),
    updateReceipt: jest.fn(),
    confirmReceipt: jest.fn(),
    deleteReceipt: jest.fn(async () => undefined),
    listStores: jest.fn(async () => []),
  } as unknown as jest.Mocked<ReceiptApi>;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockRepo.clear();
  mockApi = makeApi();
  mockOnline = true;
  mockSessionState = { activeHouseholdId: HOUSEHOLD_ID };
  mockListCachedHouseholds.mockReturnValue([HOUSEHOLD]);
  mockService = new ReceiptService({
    api: mockApi,
    repository: mockRepo,
    isOnline: async () => mockOnline,
    now: () => NOW,
    newId: () => 'new-id',
  });
});

describe('ReceiptListScreen: estados locales y refresco', () => {
  it('en modo avión muestra los tickets de SQLite, aviso offline y navega a escanear', async () => {
    mockOnline = false;
    mockRepo.seedReceiptWithLines(receipt(), []);
    const { getByTestId, getByText } = await renderWithProviders(<ReceiptListScreen />);

    await waitFor(() => expect(getByTestId('receipt-row-r1')).toBeTruthy());
    expect(getByTestId('receipts-offline-notice')).toBeTruthy();
    expect(getByText('Carrefour')).toBeTruthy();
    expect(getByTestId('receipt-status-label-r1').props.children).toBe('Por revisar');
    expect(mockApi.listStores).not.toHaveBeenCalled();

    await fireEvent.press(getByTestId('receipts-scan'));
    expect(mockPush).toHaveBeenCalledWith('/receipts/scan');
    await fireEvent.press(getByTestId('receipt-open-r1'));
    expect(mockPush).toHaveBeenCalledWith('/receipts/r1');
  });

  it('muestra el estado vacío cuando no hay tickets', async () => {
    mockOnline = false;
    const { getByTestId, queryByTestId } = await renderWithProviders(<ReceiptListScreen />);

    await waitFor(() => expect(getByTestId('receipts-empty')).toBeTruthy());
    expect(queryByTestId('receipts-loading')).toBeNull();
  });

  it('muestra carga mientras refresca y luego el ticket remoto', async () => {
    let resolveStores!: (stores: []) => void;
    mockApi.listStores.mockReturnValue(
      new Promise((resolve) => {
        resolveStores = resolve;
      }),
    );
    mockApi.listReceipts.mockResolvedValue(page([summary('r2')]));
    mockApi.getReceipt.mockResolvedValue(detail('r2'));

    const { getByTestId, queryByTestId } = await renderWithProviders(<ReceiptListScreen />);
    expect(getByTestId('receipts-loading')).toBeTruthy();
    await waitFor(() => expect(mockApi.listStores).toHaveBeenCalledTimes(1));

    await act(async () => {
      resolveStores([]);
    });

    await waitFor(() => expect(getByTestId('receipt-row-r2')).toBeTruthy());
    expect(queryByTestId('receipts-loading')).toBeNull();
  });

  it('no pisa borradores locales pendientes al refrescar la caché', async () => {
    mockApi.createReceipt.mockRejectedValue(new ApiError({ status: null, code: 'network' }));
    mockApi.listReceipts.mockResolvedValue(page([summary('r2')]));
    mockApi.getReceipt.mockResolvedValue(detail('r2'));
    mockRepo.seedReceiptWithLines(
      receipt({
        id: 'r-local',
        localStatus: 'PENDING_PARSE',
        serverStatus: null,
        storeName: null,
        createdAt: '2026-12-03T12:00:00.000Z',
      }),
      [],
    );

    const { getByTestId } = await renderWithProviders(<ReceiptListScreen />);

    await waitFor(() => expect(getByTestId('receipt-row-r2')).toBeTruthy());
    expect(mockApi.createReceipt).toHaveBeenCalledWith(HOUSEHOLD_ID, {
      id: 'r-local',
      rawText: 'ticket',
    });
    expect(getByTestId('receipt-row-r-local')).toBeTruthy();
    expect(getByTestId('receipt-status-label-r-local').props.children).toBe(
      'Pendiente de analizar',
    );
    expect(mockRepo.getReceipt(HOUSEHOLD_ID, 'r-local')?.localStatus).toBe('PENDING_PARSE');
  });

  it('muestra error de refresco y permite reintentar', async () => {
    mockApi.listStores.mockRejectedValueOnce(new ApiError({ status: null, code: 'network' }));
    const { getByTestId, queryByTestId } = await renderWithProviders(<ReceiptListScreen />);

    await waitFor(() => expect(getByTestId('receipts-error')).toBeTruthy());

    mockApi.listStores.mockResolvedValueOnce([]);
    mockApi.listReceipts.mockResolvedValueOnce(page([]));
    await fireEvent.press(getByTestId('receipts-retry'));

    await waitFor(() => expect(getByTestId('receipts-empty')).toBeTruthy());
    expect(queryByTestId('receipts-error')).toBeNull();
    expect(mockApi.listStores).toHaveBeenCalledTimes(2);
  });
});

describe('ReceiptListScreen: borrado', () => {
  it('borra sin red un borrador local pendiente tras confirmar', async () => {
    mockOnline = false;
    mockRepo.seedReceiptWithLines(
      receipt({ id: 'r-local', localStatus: 'PENDING_PARSE', serverStatus: null }),
      [],
    );
    const { getByTestId, queryByTestId } = await renderWithProviders(<ReceiptListScreen />);

    await fireEvent.press(getByTestId('receipt-delete-r-local'));
    expect(getByTestId('receipt-confirm-delete-r-local')).toBeTruthy();
    await fireEvent.press(getByTestId('receipt-confirm-delete-r-local'));

    await waitFor(() => expect(queryByTestId('receipt-row-r-local')).toBeNull());
    expect(mockRepo.getReceipt(HOUSEHOLD_ID, 'r-local')).toBeNull();
    expect(mockApi.deleteReceipt).not.toHaveBeenCalled();
  });

  it('no borra sin red un ticket que ya conoce el servidor y muestra el motivo', async () => {
    mockOnline = false;
    mockRepo.seedReceiptWithLines(receipt({ id: 'r-server' }), []);
    const { getByTestId } = await renderWithProviders(<ReceiptListScreen />);

    await fireEvent.press(getByTestId('receipt-delete-r-server'));
    await fireEvent.press(getByTestId('receipt-confirm-delete-r-server'));

    await waitFor(() => expect(getByTestId('receipts-action-error')).toBeTruthy());
    expect(getByTestId('receipt-row-r-server')).toBeTruthy();
    expect(mockRepo.getReceipt(HOUSEHOLD_ID, 'r-server')).not.toBeNull();
  });

  it('borra en servidor y en local un ticket ya sincronizado cuando hay red', async () => {
    mockRepo.seedReceiptWithLines(receipt({ id: 'r-server' }), []);
    mockApi.listStores.mockResolvedValue([{ id: 's1', name: 'Carrefour', createdAt: NOW }]);
    mockApi.listReceipts.mockResolvedValue(page([summary('r-server')]));
    mockApi.getReceipt.mockResolvedValue(detail('r-server'));
    const { getByTestId, queryByTestId } = await renderWithProviders(<ReceiptListScreen />);

    await waitFor(() => expect(getByTestId('receipt-row-r-server')).toBeTruthy());
    await fireEvent.press(getByTestId('receipt-delete-r-server'));
    await fireEvent.press(getByTestId('receipt-confirm-delete-r-server'));

    await waitFor(() => expect(queryByTestId('receipt-row-r-server')).toBeNull());
    expect(mockApi.deleteReceipt).toHaveBeenCalledWith(HOUSEHOLD_ID, 'r-server');
    expect(mockRepo.getReceipt(HOUSEHOLD_ID, 'r-server')).toBeNull();
  });
});
