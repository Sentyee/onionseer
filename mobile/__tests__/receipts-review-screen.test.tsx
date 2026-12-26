import { fireEvent, waitFor } from '@testing-library/react-native';

import { ApiError } from '@/src/core/network/apiError';

import type { FoodCatalogEntry, ShelfLifeRule } from '@/src/features/catalog/domain/catalog';
import type { ReceiptApi } from '@/src/features/receipts/data/receiptsApi';
import { ReceiptService } from '@/src/features/receipts/data/receiptService';
import type { ReceiptDetailDto } from '@/src/features/receipts/domain/receiptApi';
import type { Receipt, ReceiptLine } from '@/src/features/receipts/domain/types';
import ReceiptReviewScreen from '@/src/features/receipts/ui/ReceiptReviewScreen';
import { MemoryCatalogRepository } from '../test-utils/memoryCatalogRepository';
import { MemoryInventoryStore, createTestContext } from '../test-utils/memoryInventoryStore';
import { memoryReceiptConfirmationTransaction } from '../test-utils/memoryReceiptConfirmationTransaction';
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

const FOOD_LECHE: FoodCatalogEntry = {
  id: 'food-leche',
  nameEs: 'Leche',
  nameEn: 'Milk',
  foodGroup: 'LACTEO',
  defaultUnit: 'L',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};
const RULE_LECHE: ShelfLifeRule = {
  id: 'rule-leche',
  foodId: FOOD_LECHE.id,
  foodGroup: null,
  location: 'FRIDGE',
  state: 'SEALED',
  days: 7,
  notesEs: null,
  notesEn: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const mockBack = jest.fn();
const mockReplace = jest.fn();
const mockPush = jest.fn();
const mockParams: { id?: string } = { id: 'r1' };
jest.mock('expo-router', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    useRouter: () => ({ back: mockBack, replace: mockReplace, push: mockPush }),
    useLocalSearchParams: () => mockParams,
    useFocusEffect: (callback: () => void) => {
      React.useEffect(callback, [callback]);
    },
    Redirect: ({ href }: { href: string }) =>
      React.createElement(Text, { testID: 'redirect' }, href),
  };
});

const mockRepo = new MemoryReceiptRepository();
const mockStore = new MemoryInventoryStore();
const mockCatalog = new MemoryCatalogRepository();
const mockContext = {
  ...createTestContext('2026-12-03T10:00:00.000Z'),
  catalog: mockCatalog,
  timezoneFor: () => HOUSEHOLD.timezone,
};
let mockService: ReceiptService;
let mockApi: jest.Mocked<ReceiptApi>;

jest.mock('@/src/services', () => ({
  getAppDatabase: () => ({}),
  getCatalogRepository: () => mockCatalog,
  getInventoryStore: () => mockStore,
  getReceiptRepository: () => mockRepo,
  getReceiptService: () => mockService,
  get inventoryContext() {
    return mockContext;
  },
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
    purchasedAt: '2026-12-01',
    totalCents: 200,
    rawOcrText: 'CARREFOUR\nLECHE 2,00\nTOTAL 2,00',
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

function line(overrides: Partial<ReceiptLine> = {}): ReceiptLine {
  return {
    id: 'l1',
    receiptId: 'r1',
    lineNo: 1,
    rawText: 'LECHE 2,00',
    parsedName: 'Leche',
    quantityMilli: 2000,
    unit: 'L',
    unitPriceCents: 100,
    totalPriceCents: 200,
    matchedProductId: null,
    newProductId: null,
    newProductCatalogFoodId: null,
    newProductFoodGroup: null,
    location: 'PANTRY',
    printedExpiry: null,
    expiresOn: null,
    expirySource: null,
    lotId: null,
    movementId: null,
    lotQuantityMilli: null,
    lotUnit: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function detail(overrides: Partial<ReceiptDetailDto> = {}): ReceiptDetailDto {
  return {
    id: 'r1',
    storeId: 's1',
    storeName: 'Carrefour',
    purchasedAt: '2026-12-01',
    totalCents: 200,
    rawOcrText: 'CARREFOUR\nLECHE 2,00\nTOTAL 2,00',
    status: 'PENDING_REVIEW',
    parserKey: 'CARREFOUR',
    uploadedBy: 'u1',
    confirmedBy: null,
    createdAt: NOW,
    updatedAt: NOW,
    confirmedAt: null,
    lines: [
      {
        id: 'l1',
        lineNo: 1,
        rawText: 'LECHE 2,00',
        parsedName: 'Leche',
        quantityMilli: 2000,
        unit: 'L',
        unitPriceCents: 100,
        totalPriceCents: 200,
        matchedProductId: 'p-leche',
      },
    ],
    ...overrides,
  };
}

function makeApi(): jest.Mocked<ReceiptApi> {
  return {
    createReceipt: jest.fn(),
    listReceipts: jest.fn(),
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
  mockStore.clear();
  mockStore.addHousehold(HOUSEHOLD_ID);
  mockStore.products.set('p-leche', {
    id: 'p-leche',
    householdId: HOUSEHOLD_ID,
    catalogFoodId: FOOD_LECHE.id,
    name: 'Leche',
    barcode: null,
    foodGroup: 'LACTEO',
    defaultUnit: 'L',
    isPriority: false,
    minQuantityMilli: null,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    syncStatus: 'SYNCED',
    localRevision: 0,
    rejectedReason: null,
    everSynced: true,
  });
  mockCatalog.foods.clear();
  mockCatalog.rules.clear();
  mockCatalog.applySync([FOOD_LECHE], [RULE_LECHE], NOW);
  mockRepo.seedStore({
    id: 's1',
    householdId: HOUSEHOLD_ID,
    name: 'Carrefour',
    normalizedName: 'carrefour',
    createdAt: NOW,
  });
  mockParams.id = 'r1';
  mockOnline = true;
  mockListCachedHouseholds.mockReturnValue([HOUSEHOLD]);
  mockSessionState = { activeHouseholdId: HOUSEHOLD_ID };
  mockApi = makeApi();
  mockService = new ReceiptService({
    api: mockApi,
    repository: mockRepo,
    isOnline: async () => mockOnline,
    now: () => mockContext.now(),
    newId: () => mockContext.newId(),
    confirmationTransaction: memoryReceiptConfirmationTransaction(mockRepo, mockStore),
    catalog: mockCatalog,
  });
});

describe('ReceiptReviewScreen: revisión obligatoria', () => {
  it('bloquea confirmar hasta que producto y caducidad son válidos, guarda y sincroniza', async () => {
    mockRepo.seedReceiptWithLines(receipt(), [line()]);
    mockApi.updateReceipt.mockResolvedValue(detail());
    mockApi.confirmReceipt.mockResolvedValue({
      ...detail(),
      status: 'CONFIRMED',
      confirmedBy: 'u1',
      confirmedAt: NOW,
      updatedAt: NOW,
    });
    const { getByTestId, queryByTestId, getByText } = await renderWithProviders(
      <ReceiptReviewScreen />,
    );

    await waitFor(() => expect(getByTestId('receipt-review-ticket-card')).toBeTruthy());
    expect(getByTestId('receipt-confirm-blocked')).toBeTruthy();
    await fireEvent.press(getByTestId('receipt-confirm'));
    expect(mockApi.updateReceipt).not.toHaveBeenCalled();
    expect(mockRepo.getReceipt(HOUSEHOLD_ID, 'r1')?.localDirty).toBe(false);

    await fireEvent.press(getByTestId('receipt-line-l1-product-p-leche'));
    await fireEvent.press(getByTestId('receipt-line-l1-location-FRIDGE'));

    await waitFor(() => expect(queryByTestId('receipt-confirm-blocked')).toBeNull());
    expect(getByTestId('receipt-line-l1-expiry-origin')).toBeTruthy();
    expect(getByTestId('receipt-line-l1-expires-on').props.value).toBe('2026-12-08');

    await fireEvent.press(getByTestId('receipt-save'));
    await waitFor(() => expect(getByTestId('receipt-review-feedback')).toBeTruthy());
    expect(getByText('Borrador guardado y sincronizado.')).toBeTruthy();
    expect(mockApi.updateReceipt).toHaveBeenCalledWith(HOUSEHOLD_ID, 'r1', {
      storeId: 's1',
      purchasedAt: '2026-12-01',
      total: '2.00',
      lines: [
        {
          id: 'l1',
          rawText: 'LECHE 2,00',
          parsedName: 'Leche',
          quantity: '2',
          unit: 'L',
          unitPrice: '1.00',
          totalPrice: '2.00',
          matchedProductId: 'p-leche',
        },
      ],
    });
    expect(mockRepo.getReceipt(HOUSEHOLD_ID, 'r1')?.localDirty).toBe(false);
    expect(mockRepo.listLines('r1')[0]).toMatchObject({
      matchedProductId: 'p-leche',
      location: 'FRIDGE',
      expiresOn: '2026-12-08',
      expirySource: 'RULE',
    });

    await fireEvent.press(getByTestId('receipt-confirm'));
    await waitFor(() => expect(getByTestId('receipt-review-feedback')).toBeTruthy());
    expect(getByText('Ticket confirmado. Los lotes ya están en el inventario.')).toBeTruthy();
    expect(mockApi.confirmReceipt).toHaveBeenCalledWith(
      HOUSEHOLD_ID,
      'r1',
      expect.objectContaining({
        storeId: 's1',
        purchasedAt: '2026-12-01',
        total: '2.00',
        lines: [
          expect.objectContaining({
            id: 'l1',
            product: { productId: 'p-leche' },
            lot: expect.objectContaining({
              location: 'FRIDGE',
              unit: 'L',
              quantity: '2',
              expiresOn: '2026-12-08',
              expirySource: 'RULE',
            }),
          }),
        ],
      }),
    );
    expect(mockRepo.getReceipt(HOUSEHOLD_ID, 'r1')).toMatchObject({
      localStatus: 'CONFIRMED',
      serverStatus: 'CONFIRMED',
      pendingConfirmation: false,
    });
    expect(mockStore.items.size).toBe(1);
    expect(mockStore.movements.size).toBe(1);
  });

  it('crea un producto nuevo local con caducidad manual y guarda sin red', async () => {
    mockOnline = false;
    mockRepo.seedReceiptWithLines(receipt(), [
      line({
        parsedName: 'Jabón',
        quantityMilli: 1000,
        unit: 'UNIT',
        unitPriceCents: null,
        totalPriceCents: 140,
      }),
    ]);
    mockRepo.receipts.set('r1', {
      ...receipt(),
      totalCents: 140,
      rawOcrText: 'JABON 1,40\nTOTAL 1,40',
    });
    const { getByTestId, getByText, queryByTestId } = await renderWithProviders(
      <ReceiptReviewScreen />,
    );

    await waitFor(() => expect(getByTestId('receipt-review-ticket-card')).toBeTruthy());
    expect(getByTestId('receipt-review-offline-notice')).toBeTruthy();
    await fireEvent.press(getByTestId('receipt-line-l1-product-new'));
    expect(getByTestId('receipt-line-l1-new-product-hint')).toBeTruthy();
    expect(queryByTestId('receipt-confirm-blocked')).toBeTruthy();

    await fireEvent.changeText(getByTestId('receipt-line-l1-expires-on'), '2026-12-20');
    await waitFor(() => expect(queryByTestId('receipt-confirm-blocked')).toBeNull());
    expect(getByTestId('receipt-line-l1-expiry-origin')).toBeTruthy();

    await fireEvent.press(getByTestId('receipt-save'));
    await waitFor(() => expect(getByTestId('receipt-review-feedback')).toBeTruthy());
    expect(getByText('Borrador guardado en el dispositivo.')).toBeTruthy();
    expect(mockApi.updateReceipt).not.toHaveBeenCalled();
    const savedReceipt = mockRepo.getReceipt(HOUSEHOLD_ID, 'r1');
    expect(savedReceipt?.localDirty).toBe(true);
    const savedLine = mockRepo.listLines('r1')[0];
    expect(savedLine.newProductId).toBeTruthy();
    expect(savedLine.matchedProductId).toBeNull();
    expect(savedLine.expiresOn).toBe('2026-12-20');
    expect(savedLine.expirySource).toBe('USER');
  });

  it('confirma sin red: crea los lotes una vez, queda pendiente y reintenta al volver la red', async () => {
    mockOnline = false;
    mockRepo.seedReceiptWithLines(receipt(), [
      line({
        matchedProductId: 'p-leche',
        location: 'FRIDGE',
        expiresOn: '2026-12-08',
        expirySource: 'RULE',
      }),
    ]);
    mockApi.confirmReceipt.mockResolvedValue({
      ...detail(),
      status: 'CONFIRMED',
      confirmedBy: 'u1',
      confirmedAt: NOW,
      updatedAt: NOW,
    });
    const { getByTestId, getByText, queryByTestId } = await renderWithProviders(
      <ReceiptReviewScreen />,
    );

    await waitFor(() => expect(getByTestId('receipt-review-ticket-card')).toBeTruthy());
    expect(queryByTestId('receipt-confirm-blocked')).toBeNull();
    await fireEvent.press(getByTestId('receipt-confirm'));

    await waitFor(() => expect(getByTestId('receipt-confirm-retry')).toBeTruthy());
    expect(
      getByText(
        'Sin conexión: los lotes ya están guardados en el dispositivo. La confirmación se enviará al recuperar la red.',
      ),
    ).toBeTruthy();
    expect(mockApi.confirmReceipt).not.toHaveBeenCalled();
    expect(mockRepo.getReceipt(HOUSEHOLD_ID, 'r1')).toMatchObject({
      localStatus: 'CONFIRM_PENDING',
      pendingConfirmation: true,
    });
    const savedLine = mockRepo.listLines('r1')[0];
    expect(savedLine.lotId).toBeTruthy();
    expect(savedLine.movementId).toBeTruthy();
    expect(savedLine.lotUnit).toBe('L');
    expect(mockStore.items.size).toBe(1);
    expect(mockStore.movements.size).toBe(1);

    mockOnline = true;
    await fireEvent.press(getByTestId('receipt-confirm-retry'));
    await waitFor(() =>
      expect(mockRepo.getReceipt(HOUSEHOLD_ID, 'r1')?.localStatus).toBe('CONFIRMED'),
    );
    expect(mockApi.confirmReceipt).toHaveBeenCalledTimes(1);
    expect(mockStore.items.size).toBe(1);
    expect(mockStore.movements.size).toBe(1);
  });

  it('muestra el rechazo del servidor en el ticket sin duplicar lotes', async () => {
    mockRepo.seedReceiptWithLines(receipt(), [
      line({
        matchedProductId: 'p-leche',
        location: 'FRIDGE',
        expiresOn: '2026-12-08',
        expirySource: 'RULE',
      }),
    ]);
    mockApi.confirmReceipt.mockRejectedValue(new ApiError({ status: 400, code: 'validation' }));
    const { getByTestId, getByText } = await renderWithProviders(<ReceiptReviewScreen />);

    await waitFor(() => expect(getByTestId('receipt-review-ticket-card')).toBeTruthy());
    await fireEvent.press(getByTestId('receipt-confirm'));

    await waitFor(() => expect(getByTestId('receipt-review-error')).toBeTruthy());
    expect(getByText('El ticket tiene datos no válidos.')).toBeTruthy();
    expect(mockRepo.getReceipt(HOUSEHOLD_ID, 'r1')).toMatchObject({
      localStatus: 'ERROR',
      errorReason: 'validation',
      pendingConfirmation: false,
    });
    expect(mockStore.items.size).toBe(1);
    expect(mockStore.movements.size).toBe(1);
  });

  it('permite añadir y eliminar líneas y muestra errores de validación', async () => {
    mockRepo.seedReceiptWithLines(receipt(), [line()]);
    const { getByTestId, getAllByTestId, getByText, queryByTestId } = await renderWithProviders(
      <ReceiptReviewScreen />,
    );

    await waitFor(() => expect(getByTestId('receipt-review-ticket-card')).toBeTruthy());
    await fireEvent.press(getByTestId('receipt-line-l1-product-p-leche'));
    await fireEvent.press(getByTestId('receipt-line-l1-location-FRIDGE'));
    await waitFor(() => expect(queryByTestId('receipt-confirm-blocked')).toBeNull());

    await fireEvent.press(getByTestId('receipt-add-line'));
    expect(getByText('Línea 2')).toBeTruthy();
    expect(getAllByTestId(/^receipt-line-.*-remove$/)).toHaveLength(2);
    expect(getByTestId('receipt-confirm-blocked')).toBeTruthy();

    const removeButtons = getAllByTestId(/^receipt-line-.*-remove$/);
    await fireEvent.press(removeButtons[1]);
    expect(queryByTestId('receipt-confirm-blocked')).toBeNull();
  });
});

describe('ReceiptReviewScreen: estados de ticket', () => {
  it('en PENDING_PARSE offline muestra el texto OCR y reintenta manualmente', async () => {
    mockOnline = false;
    mockRepo.seedReceiptWithLines(
      receipt({
        localStatus: 'PENDING_PARSE',
        serverStatus: null,
        storeId: null,
        storeName: null,
        purchasedAt: null,
        totalCents: null,
      }),
      [],
    );
    const spy = jest.spyOn(mockService, 'processDraft');
    const { getByTestId, getByText } = await renderWithProviders(<ReceiptReviewScreen />);

    expect(getByTestId('receipt-review-pending')).toBeTruthy();
    expect(getByText('Texto reconocido')).toBeTruthy();
    expect(getByTestId('receipt-raw-text').props.children).toBe(
      'CARREFOUR\nLECHE 2,00\nTOTAL 2,00',
    );
    await fireEvent.press(getByTestId('receipt-review-retry'));
    await waitFor(() => expect(spy).toHaveBeenCalledWith(HOUSEHOLD_ID, 'r1'));
    expect(mockApi.createReceipt).not.toHaveBeenCalled();
  });

  it('en PENDING_PARSE con red analiza automáticamente y pasa a revisión', async () => {
    mockRepo.seedReceiptWithLines(
      receipt({
        localStatus: 'PENDING_PARSE',
        serverStatus: null,
        storeId: null,
        storeName: null,
        purchasedAt: null,
        totalCents: null,
      }),
      [],
    );
    mockApi.createReceipt.mockResolvedValue(detail());
    const { getByTestId } = await renderWithProviders(<ReceiptReviewScreen />);

    await waitFor(() => expect(getByTestId('receipt-review-ticket-card')).toBeTruthy());
    expect(mockApi.createReceipt).toHaveBeenCalledWith(HOUSEHOLD_ID, {
      id: 'r1',
      rawText: 'CARREFOUR\nLECHE 2,00\nTOTAL 2,00',
    });
  });

  it('en ERROR muestra el motivo y permite borrar el borrador', async () => {
    mockRepo.seedReceiptWithLines(
      receipt({
        localStatus: 'ERROR',
        serverStatus: null,
        errorReason: 'validation',
      }),
      [],
    );
    const { getByTestId, getByText } = await renderWithProviders(<ReceiptReviewScreen />);

    expect(getByTestId('receipt-review-error')).toBeTruthy();
    expect(getByText('El ticket tiene datos no válidos.')).toBeTruthy();
    await fireEvent.press(getByTestId('receipt-review-delete'));
    await fireEvent.press(getByTestId('receipt-review-confirm-delete'));

    await waitFor(() => expect(mockRepo.getReceipt(HOUSEHOLD_ID, 'r1')).toBeNull());
    expect(mockReplace).toHaveBeenCalledWith('/receipts');
  });

  it('muestra un ticket confirmado en modo solo lectura sin botón de confirmar', async () => {
    mockRepo.seedReceiptWithLines(
      receipt({
        localStatus: 'CONFIRMED',
        serverStatus: 'CONFIRMED',
        confirmedAt: NOW,
      }),
      [
        line({
          matchedProductId: 'p-leche',
          location: 'FRIDGE',
          expiresOn: '2026-12-08',
          expirySource: 'RULE',
        }),
      ],
    );
    const { getByTestId, queryByTestId, getByText } = await renderWithProviders(
      <ReceiptReviewScreen />,
    );

    expect(getByTestId('receipt-review-readonly')).toBeTruthy();
    expect(getByTestId('receipt-readonly-line-l1')).toBeTruthy();
    expect(getByText('Leche')).toBeTruthy();
    expect(queryByTestId('receipt-confirm')).toBeNull();
    expect(queryByTestId('receipt-save')).toBeNull();
  });

  it('muestra no encontrado si el id no existe en SQLite', async () => {
    mockParams.id = 'missing';
    const { getByText } = await renderWithProviders(<ReceiptReviewScreen />);
    expect(getByText('Ticket no encontrado')).toBeTruthy();
  });
});
