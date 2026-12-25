import { ApiError } from '@/src/core/network/apiError';
import type { ReceiptApi } from '@/src/features/receipts/data/receiptsApi';
import { ReceiptService } from '@/src/features/receipts/data/receiptService';
import { ReceiptError } from '@/src/features/receipts/domain/errors';
import type {
  ReceiptDetailDto,
  ReceiptPageDto,
  ReceiptStoreDto,
} from '@/src/features/receipts/domain/receiptApi';
import {
  formFromReceipt,
  parseReviewFormForDraft,
  recalculateReviewFormExpiries,
  type ReceiptReviewForm,
  type ReviewDraft,
} from '@/src/features/receipts/domain/review';
import type { ReceiptConfirmationTransaction } from '@/src/features/receipts/domain/confirmation';
import type { Receipt, ReceiptLine } from '@/src/features/receipts/domain/types';
import { buildConfirmPayload } from '@/src/features/receipts/domain/receiptApi';
import { convertQuantityToUnit } from '@/src/features/receipts/domain/quantityConversion';
import type { ExpiryCatalogLookup, Product } from '@/src/features/inventory/domain/types';
import { MemoryInventoryStore } from '../test-utils/memoryInventoryStore';
import { memoryReceiptConfirmationTransaction } from '../test-utils/memoryReceiptConfirmationTransaction';
import { MemoryReceiptRepository } from '../test-utils/memoryReceiptRepository';

const HOUSEHOLD = '11111111-1111-4111-8111-111111111111';
const NOW = '2026-12-03T10:00:00.000Z';
const NOW_LATER = '2026-12-03T11:00:00.000Z';

function api(): jest.Mocked<ReceiptApi> {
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

function receipt(overrides: Partial<Receipt> = {}): Receipt {
  return {
    id: 'r1',
    householdId: HOUSEHOLD,
    storeId: 's1',
    storeName: 'Carrefour',
    purchasedAt: '2026-12-01',
    totalCents: 893,
    rawOcrText: 'CARREFOUR\nTOTAL 8,93',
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
    matchedProductId: 'p-leche',
    newProductId: null,
    newProductCatalogFoodId: null,
    newProductFoodGroup: null,
    location: 'FRIDGE',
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
    totalCents: 893,
    rawOcrText: 'CARREFOUR\nTOTAL 8,93',
    status: 'PENDING_REVIEW',
    parserKey: 'CARREFOUR',
    uploadedBy: 'u1',
    confirmedBy: null,
    createdAt: NOW,
    updatedAt: NOW_LATER,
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

function store(overrides: Partial<ReceiptStoreDto> = {}): ReceiptStoreDto {
  return { id: 's1', name: 'Carrefour', createdAt: NOW, ...overrides };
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

function summary(
  overrides: Partial<ReceiptPageDto['content'][number]> = {},
): ReceiptPageDto['content'][number] {
  return {
    id: 'r1',
    storeId: 's1',
    storeName: 'Carrefour',
    purchasedAt: '2026-12-01',
    totalCents: 893,
    status: 'PENDING_REVIEW',
    parserKey: 'CARREFOUR',
    createdAt: NOW,
    updatedAt: NOW_LATER,
    confirmedAt: null,
    ...overrides,
  };
}

const PRODUCT: Product = {
  id: 'p-leche',
  householdId: HOUSEHOLD,
  catalogFoodId: null,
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
};
const CATALOG: ExpiryCatalogLookup = { getFood: () => null, listRules: () => [] };

function makeService(
  options: {
    online?: boolean;
    repo?: MemoryReceiptRepository;
    api?: jest.Mocked<ReceiptApi>;
    store?: MemoryInventoryStore;
    catalog?: ExpiryCatalogLookup;
    confirmationTransaction?: ReceiptConfirmationTransaction;
  } = {},
) {
  const repo = options.repo ?? new MemoryReceiptRepository();
  const store = options.store ?? new MemoryInventoryStore();
  const catalog = options.catalog ?? CATALOG;
  const mockApi = options.api ?? api();
  let online = options.online ?? true;
  let nextId = 0;
  const changes = jest.fn();
  const service = new ReceiptService({
    api: mockApi,
    repository: repo,
    isOnline: async () => online,
    now: () => NOW,
    newId: () => `id-${++nextId}`,
    onLocalChange: changes,
    confirmationTransaction:
      options.confirmationTransaction ?? memoryReceiptConfirmationTransaction(repo, store),
    catalog,
  });
  return {
    repo,
    store,
    api: mockApi,
    changes,
    service,
    setOnline: (value: boolean) => {
      online = value;
    },
  };
}

describe('ReceiptService: borradores y análisis', () => {
  it('guarda un borrador PENDING_PARSE normalizado y rechaza texto vacío', () => {
    const { service, repo, changes } = makeService();
    const draft = service.createLocalDraft(HOUSEHOLD, '  CARREFOUR \r\n TOTAL 8,93  ', 'r1');

    expect(draft).toMatchObject({
      id: 'r1',
      localStatus: 'PENDING_PARSE',
      rawOcrText: 'CARREFOUR\nTOTAL 8,93',
      serverStatus: null,
    });
    expect(repo.getReceipt(HOUSEHOLD, 'r1')).toEqual(draft);
    expect(repo.listLines('r1')).toEqual([]);
    expect(changes).toHaveBeenCalledWith(HOUSEHOLD);
    expect(() => service.createLocalDraft(HOUSEHOLD, '   ')).toThrow(ReceiptError);
  });

  it('envía el texto al POST y guarda el borrador PENDING_REVIEW devuelto', async () => {
    const { service, repo, api: mockApi, changes } = makeService();
    service.createLocalDraft(HOUSEHOLD, 'CARREFOUR\nTOTAL 8,93', 'r1');
    mockApi.createReceipt.mockResolvedValue(
      detail({
        rawOcrText: 'CARREFOUR\nTOTAL 8,93',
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
            matchedProductId: null,
          },
        ],
      }),
    );

    const result = await service.processDraft(HOUSEHOLD, 'r1');

    expect(mockApi.createReceipt).toHaveBeenCalledWith(HOUSEHOLD, {
      id: 'r1',
      rawText: 'CARREFOUR\nTOTAL 8,93',
    });
    expect(result).toMatchObject({
      localStatus: 'PENDING_REVIEW',
      serverStatus: 'PENDING_REVIEW',
      localDirty: false,
      parserKey: 'CARREFOUR',
    });
    expect(repo.listLines('r1')[0]).toMatchObject({
      id: 'l1',
      location: 'PANTRY',
      expiresOn: null,
      expirySource: null,
    });
    expect(changes).toHaveBeenCalledTimes(2);
  });

  it('mantiene PENDING_PARSE sin red o ante fallos transitorios y marca ERROR si el rechazo es permanente', async () => {
    const offline = makeService({ online: false });
    offline.service.createLocalDraft(HOUSEHOLD, 'ticket', 'r1');
    await expect(offline.service.processDraft(HOUSEHOLD, 'r1')).resolves.toMatchObject({
      localStatus: 'PENDING_PARSE',
    });
    expect(offline.api.createReceipt).not.toHaveBeenCalled();

    const transient = makeService();
    transient.service.createLocalDraft(HOUSEHOLD, 'ticket', 'r1');
    transient.api.createReceipt.mockRejectedValue(new ApiError({ status: null, code: 'network' }));
    await expect(transient.service.processDraft(HOUSEHOLD, 'r1')).resolves.toMatchObject({
      localStatus: 'PENDING_PARSE',
    });

    const permanent = makeService();
    permanent.service.createLocalDraft(HOUSEHOLD, 'ticket', 'r1');
    permanent.api.createReceipt.mockRejectedValue(
      new ApiError({ status: 409, code: 'receipt_text_mismatch' }),
    );
    const failed = await permanent.service.processDraft(HOUSEHOLD, 'r1');
    expect(failed).toMatchObject({
      localStatus: 'ERROR',
      errorReason: 'receipt_text_mismatch',
    });
    expect(permanent.repo.getReceipt(HOUSEHOLD, 'r1')?.localStatus).toBe('ERROR');
  });
});

describe('ReceiptService: revisión local y sincronización', () => {
  function readyForm(overrides: Partial<ReceiptReviewForm> = {}): ReceiptReviewForm {
    const base = formFromReceipt(
      receipt(),
      [line({ location: 'FRIDGE', expirySource: null, expiresOn: null })],
      {
        nowIso: NOW,
        timezone: 'Europe/Madrid',
        products: [PRODUCT],
        catalog: CATALOG,
      },
    );
    return recalculateReviewFormExpiries(
      {
        ...base,
        storeId: 's1',
        storeName: 'Carrefour',
        purchasedAt: '2026-12-01',
        total: '8.93',
        lines: base.lines.map((formLine) => ({
          ...formLine,
          quantity: '2',
          totalPrice: '2.00',
          unitPrice: '1.00',
          location: 'FRIDGE',
          expiresOn: '2026-12-20',
          expirySource: 'USER',
          ...overrides.lines?.[0],
        })),
      },
      {
        nowIso: NOW,
        timezone: 'Europe/Madrid',
        products: [PRODUCT],
        catalog: CATALOG,
      },
    );
  }

  it('guarda la revisión en SQLite aunque no haya red y la envía al recuperar conexión', async () => {
    const { service, repo, api: mockApi, setOnline } = makeService({ online: false });
    repo.seedReceiptWithLines(receipt(), [line()]);
    const form = readyForm();
    const draft = parseReviewFormForDraft(form).draft!;

    const saved = await service.saveReviewDraft(HOUSEHOLD, 'r1', draft);

    expect(saved.synced).toBe(false);
    expect(saved.error).toBeNull();
    expect(mockApi.updateReceipt).not.toHaveBeenCalled();
    expect(repo.getReceipt(HOUSEHOLD, 'r1')).toMatchObject({
      localDirty: true,
      totalCents: 893,
    });
    expect(repo.listLines('r1')[0]).toMatchObject({
      location: 'FRIDGE',
      expiresOn: '2026-12-20',
      expirySource: 'USER',
    });

    setOnline(true);
    mockApi.updateReceipt.mockResolvedValue(
      detail({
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
      }),
    );

    await service.syncPending(HOUSEHOLD);

    expect(mockApi.updateReceipt).toHaveBeenCalledWith(
      HOUSEHOLD,
      'r1',
      expect.objectContaining({
        storeId: 's1',
        purchasedAt: '2026-12-01',
        total: '8.93',
        lines: [expect.objectContaining({ id: 'l1', quantity: '2', totalPrice: '2.00' })],
      }),
    );
    expect(repo.getReceipt(HOUSEHOLD, 'r1')?.localDirty).toBe(false);
    expect(repo.listLines('r1')[0]).toMatchObject({
      location: 'FRIDGE',
      expiresOn: '2026-12-20',
      expirySource: 'USER',
    });
  });

  it('devuelve error de sincronización sin perder la revisión local', async () => {
    const { service, repo, api: mockApi } = makeService();
    repo.seedReceiptWithLines(receipt(), [line()]);
    mockApi.updateReceipt.mockRejectedValue(new ApiError({ status: null, code: 'network' }));
    const draft = parseReviewFormForDraft(readyForm()).draft!;

    const result = await service.saveReviewDraft(HOUSEHOLD, 'r1', draft);

    expect(result.synced).toBe(false);
    expect(result.error).toBeInstanceOf(ApiError);
    expect(result.receipt.localDirty).toBe(true);
    expect(repo.getReceipt(HOUSEHOLD, 'r1')?.localDirty).toBe(true);
  });

  it('rechaza revisar tickets confirmados o inexistentes', async () => {
    const { service, repo } = makeService();
    repo.seedReceiptWithLines(
      receipt({ id: 'r2', localStatus: 'CONFIRMED', serverStatus: 'CONFIRMED' }),
      [],
    );
    const draft = parseReviewFormForDraft(readyForm()).draft!;
    await expect(service.saveReviewDraft(HOUSEHOLD, 'r2', draft)).rejects.toMatchObject({
      code: 'immutable',
    });
    await expect(service.saveReviewDraft(HOUSEHOLD, 'missing', draft)).rejects.toMatchObject({
      code: 'not_found',
    });
  });
});

describe('ReceiptService: refresco de caché y borrado', () => {
  it('refresca tiendas y tickets sin pisar borradores locales pendientes ni resucitar borrados', async () => {
    const { service, repo, api: mockApi } = makeService();
    repo.seedReceiptWithLines(
      receipt({ id: 'r-pending', localStatus: 'PENDING_PARSE', serverStatus: null }),
      [],
    );
    repo.seedReceiptWithLines(receipt({ id: 'r-dirty', localDirty: true }), [
      line({ id: 'l-dirty', receiptId: 'r-dirty', parsedName: 'Local' }),
    ]);
    repo.seedReceiptWithLines(receipt({ id: 'r-update', updatedAt: NOW }), [
      line({ id: 'l1', receiptId: 'r-update', location: 'FREEZER' }),
    ]);
    repo.seedReceiptWithLines(
      receipt({
        id: 'r-stale',
        localStatus: 'CONFIRMED',
        serverStatus: 'CONFIRMED',
      }),
      [],
    );
    mockApi.listStores.mockResolvedValue([store()]);
    mockApi.listReceipts
      .mockResolvedValueOnce(
        page(
          [
            summary({ id: 'r-pending', updatedAt: NOW_LATER }),
            summary({ id: 'r-dirty', updatedAt: NOW_LATER }),
            summary({ id: 'r-update', updatedAt: NOW_LATER }),
          ],
          2,
          0,
        ),
      )
      .mockResolvedValueOnce(page([summary({ id: 'r-new', updatedAt: NOW_LATER })], 2, 1));
    mockApi.getReceipt.mockImplementation(async (_householdId, receiptId) => {
      if (receiptId === 'r-update') {
        return detail({ id: 'r-update', lines: [] });
      }
      return detail({ id: 'r-new', lines: [detail().lines[0]] });
    });

    await service.refreshCache(HOUSEHOLD);

    expect(mockApi.listReceipts).toHaveBeenNthCalledWith(1, HOUSEHOLD, { page: 0, size: 100 });
    expect(mockApi.listReceipts).toHaveBeenNthCalledWith(2, HOUSEHOLD, { page: 1, size: 100 });
    expect(mockApi.getReceipt).toHaveBeenCalledTimes(2);
    expect(mockApi.getReceipt).not.toHaveBeenCalledWith(HOUSEHOLD, 'r-pending');
    expect(mockApi.getReceipt).not.toHaveBeenCalledWith(HOUSEHOLD, 'r-dirty');
    expect(repo.listStores(HOUSEHOLD)).toHaveLength(1);
    expect(repo.getReceipt(HOUSEHOLD, 'r-pending')?.localStatus).toBe('PENDING_PARSE');
    expect(repo.getReceipt(HOUSEHOLD, 'r-dirty')?.localDirty).toBe(true);
    expect(repo.getReceipt(HOUSEHOLD, 'r-stale')).toBeNull();
    expect(repo.getReceipt(HOUSEHOLD, 'r-update')?.updatedAt).toBe(NOW_LATER);
    expect(repo.getReceipt(HOUSEHOLD, 'r-new')?.localStatus).toBe('PENDING_REVIEW');
  });

  it('borra borradores locales sin red y exige conexión para los que ya conoce el servidor', async () => {
    const offline = makeService({ online: false });
    offline.repo.seedReceiptWithLines(
      receipt({ id: 'r-local', localStatus: 'PENDING_PARSE', serverStatus: null }),
      [],
    );
    await offline.service.deleteReceipt(HOUSEHOLD, 'r-local');
    expect(offline.repo.getReceipt(HOUSEHOLD, 'r-local')).toBeNull();
    expect(offline.api.deleteReceipt).not.toHaveBeenCalled();

    offline.repo.seedReceiptWithLines(receipt({ id: 'r-server' }), []);
    await expect(offline.service.deleteReceipt(HOUSEHOLD, 'r-server')).rejects.toMatchObject({
      code: 'delete_offline',
    });
    expect(offline.repo.getReceipt(HOUSEHOLD, 'r-server')).not.toBeNull();

    const online = makeService();
    online.repo.seedReceiptWithLines(receipt({ id: 'r-server' }), [line()]);
    await online.service.deleteReceipt(HOUSEHOLD, 'r-server');
    expect(online.api.deleteReceipt).toHaveBeenCalledWith(HOUSEHOLD, 'r-server');
    expect(online.repo.getReceipt(HOUSEHOLD, 'r-server')).toBeNull();
    expect(online.repo.listLines('r-server')).toEqual([]);
  });

  it('trata un 404 al borrar en servidor como ya eliminado', async () => {
    const { service, repo, api: mockApi } = makeService();
    repo.seedReceiptWithLines(receipt({ id: 'r-server' }), []);
    mockApi.deleteReceipt.mockRejectedValue(new ApiError({ status: 404, code: 'not_found' }));

    await service.deleteReceipt(HOUSEHOLD, 'r-server');

    expect(repo.getReceipt(HOUSEHOLD, 'r-server')).toBeNull();
  });
});

function draftFor(overrides: Partial<ReviewDraft> = {}): ReviewDraft {
  return {
    storeId: 's1',
    storeName: 'Carrefour',
    purchasedAt: '2026-12-01',
    totalCents: 893,
    lines: [
      {
        id: 'l1',
        rawText: 'LECHE 2,00',
        parsedName: 'Leche',
        quantityMilli: 2000,
        unit: 'L',
        unitPriceCents: 100,
        totalPriceCents: 200,
        matchedProductId: 'p-leche',
        newProductId: null,
        newProductCatalogFoodId: null,
        newProductFoodGroup: null,
        location: 'FRIDGE',
        printedExpiry: null,
        expiresOn: '2026-12-20',
        expirySource: 'USER',
      },
    ],
    ...overrides,
  };
}

function confirmedDetail(overrides: Partial<ReceiptDetailDto> = {}): ReceiptDetailDto {
  return detail({
    status: 'CONFIRMED',
    confirmedBy: 'u1',
    confirmedAt: NOW_LATER,
    updatedAt: NOW_LATER,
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
  });
}

describe('ReceiptService: confirmación offline-first', () => {
  it('crea producto/lote/movimiento una vez al confirmar sin red y reintenta con los mismos UUID', async () => {
    const store = new MemoryInventoryStore();
    store.addHousehold(HOUSEHOLD);
    const kgProduct: Product = { ...PRODUCT, defaultUnit: 'KG' };
    store.products.set(kgProduct.id, kgProduct);
    const { service, repo, api: mockApi, setOnline } = makeService({ online: false, store });
    repo.seedReceiptWithLines(receipt(), [
      line({ quantityMilli: 500_000, unit: 'G', location: 'FRIDGE' }),
    ]);
    const draft = draftFor({
      lines: [
        {
          ...draftFor().lines[0],
          quantityMilli: 500_000,
          unit: 'G',
          location: 'FRIDGE',
        },
      ],
    });

    const first = await service.confirmReceipt(HOUSEHOLD, 'r1', draft);

    expect(first.synced).toBe(false);
    expect(mockApi.confirmReceipt).not.toHaveBeenCalled();
    expect(first.receipt).toMatchObject({
      localStatus: 'CONFIRM_PENDING',
      serverStatus: 'PENDING_REVIEW',
      pendingConfirmation: true,
      localDirty: false,
      purchasedAt: '2026-12-01',
      totalCents: 893,
    });
    const savedLine = repo.listLines('r1')[0];
    expect(savedLine).toMatchObject({
      location: 'FRIDGE',
      expiresOn: '2026-12-20',
      expirySource: 'USER',
      lotQuantityMilli: 500,
      lotUnit: 'KG',
    });
    expect(savedLine.lotId).toBeTruthy();
    expect(savedLine.movementId).toBeTruthy();
    const item = store.getItem(HOUSEHOLD, savedLine.lotId!);
    expect(item).toMatchObject({
      productId: 'p-leche',
      kind: 'INGREDIENT',
      state: 'SEALED',
      quantityMilli: 500,
      unit: 'KG',
      location: 'FRIDGE',
      purchasedOn: '2026-12-01',
      expiresOn: '2026-12-20',
      expirySource: 'USER',
      syncStatus: 'PENDING_UPSERT',
      everSynced: false,
    });
    const movement = store.movements.get(savedLine.movementId!);
    expect(movement).toMatchObject({
      itemId: savedLine.lotId,
      type: 'ADD',
      quantityDeltaMilli: 500,
      toLocation: 'FRIDGE',
      syncStatus: 'PENDING_UPSERT',
    });

    // Repetir la confirmación local es idempotente: no duplica lotes ni movimientos.
    const second = await service.confirmReceipt(HOUSEHOLD, 'r1', draft);
    expect(second.receipt.localStatus).toBe('CONFIRM_PENDING');
    expect(store.items.size).toBe(1);
    expect(store.movements.size).toBe(1);
    expect(repo.listLines('r1')[0].lotId).toBe(savedLine.lotId);

    const payload = buildConfirmPayload(first.receipt, repo.listLines('r1'));
    expect(payload).toMatchObject({
      storeId: 's1',
      purchasedAt: '2026-12-01',
      total: '8.93',
      lines: [
        {
          id: 'l1',
          parsedName: 'Leche',
          quantity: '500',
          unit: 'G',
          product: { productId: 'p-leche' },
          lot: {
            id: savedLine.lotId,
            movementId: savedLine.movementId,
            location: 'FRIDGE',
            state: 'SEALED',
            quantity: '0.5',
            unit: 'KG',
            purchasedOn: '2026-12-01',
            expiresOn: '2026-12-20',
            expirySource: 'USER',
          },
        },
      ],
    });

    setOnline(true);
    mockApi.confirmReceipt.mockResolvedValue(
      confirmedDetail({
        lines: [
          {
            id: 'l1',
            lineNo: 1,
            rawText: 'LECHE 2,00',
            parsedName: 'Leche',
            quantityMilli: 500_000,
            unit: 'G',
            unitPriceCents: 100,
            totalPriceCents: 200,
            matchedProductId: 'p-leche',
          },
        ],
      }),
    );
    await service.syncPending(HOUSEHOLD);

    expect(mockApi.confirmReceipt).toHaveBeenCalledTimes(1);
    expect(mockApi.confirmReceipt).toHaveBeenCalledWith(HOUSEHOLD, 'r1', payload);
    expect(repo.getReceipt(HOUSEHOLD, 'r1')).toMatchObject({
      localStatus: 'CONFIRMED',
      serverStatus: 'CONFIRMED',
      pendingConfirmation: false,
      confirmedAt: NOW_LATER,
    });
    expect(store.items.size).toBe(1);
    expect(store.movements.size).toBe(1);
  });

  it('crea un producto nuevo local con UUID de cliente y lo envía al confirmar', async () => {
    const store = new MemoryInventoryStore();
    store.addHousehold(HOUSEHOLD);
    const { service, repo, api: mockApi } = makeService({ store });
    repo.seedReceiptWithLines(receipt(), [
      line({
        parsedName: 'Pan de molde',
        quantityMilli: 1000,
        unit: 'UNIT',
        unitPriceCents: null,
        totalPriceCents: 200,
        matchedProductId: null,
        newProductId: 'np-pan',
        newProductFoodGroup: 'CEREAL',
        location: 'PANTRY',
      }),
    ]);
    const draft = draftFor({
      lines: [
        {
          ...draftFor().lines[0],
          parsedName: 'Pan de molde',
          quantityMilli: 1000,
          unit: 'UNIT',
          unitPriceCents: null,
          totalPriceCents: 200,
          matchedProductId: null,
          newProductId: 'np-pan',
          newProductFoodGroup: 'CEREAL',
          location: 'PANTRY',
        },
      ],
    });
    mockApi.confirmReceipt.mockResolvedValue(
      confirmedDetail({
        lines: [
          {
            id: 'l1',
            lineNo: 1,
            rawText: 'LECHE 2,00',
            parsedName: 'Pan de molde',
            quantityMilli: 1000,
            unit: 'UNIT',
            unitPriceCents: null,
            totalPriceCents: 200,
            matchedProductId: 'np-pan',
          },
        ],
      }),
    );

    const result = await service.confirmReceipt(HOUSEHOLD, 'r1', draft);

    expect(result.synced).toBe(true);
    expect(result.receipt.localStatus).toBe('CONFIRMED');
    expect(store.getProduct(HOUSEHOLD, 'np-pan')).toMatchObject({
      name: 'Pan de molde',
      defaultUnit: 'UNIT',
      foodGroup: 'CEREAL',
      syncStatus: 'PENDING_UPSERT',
      everSynced: false,
    });
    const savedLine = repo.listLines('r1')[0];
    const item = store.getItem(HOUSEHOLD, savedLine.lotId!);
    expect(item).toMatchObject({
      productId: 'np-pan',
      quantityMilli: 1000,
      unit: 'UNIT',
      state: 'SEALED',
    });
    expect(mockApi.confirmReceipt).toHaveBeenCalledWith(
      HOUSEHOLD,
      'r1',
      expect.objectContaining({
        lines: [
          expect.objectContaining({
            product: {
              newProduct: {
                id: 'np-pan',
                catalogFoodId: null,
                name: 'Pan de molde',
                barcode: null,
                foodGroup: 'CEREAL',
                defaultUnit: 'UNIT',
                isPriority: false,
                minQuantity: null,
              },
            },
            lot: expect.objectContaining({
              id: savedLine.lotId,
              unit: 'UNIT',
              quantity: '1',
            }),
          }),
        ],
      }),
    );
  });

  it('mantiene la confirmación pendiente ante fallo transitorio y la reintenta sin duplicar', async () => {
    const store = new MemoryInventoryStore();
    store.addHousehold(HOUSEHOLD);
    store.products.set(PRODUCT.id, PRODUCT);
    const { service, repo, api: mockApi } = makeService({ store });
    repo.seedReceiptWithLines(receipt(), [line()]);
    mockApi.confirmReceipt.mockRejectedValueOnce(new ApiError({ status: null, code: 'network' }));

    const failed = await service.confirmReceipt(HOUSEHOLD, 'r1', draftFor());

    expect(failed.synced).toBe(false);
    expect(failed.error).toBeInstanceOf(ApiError);
    expect(failed.receipt.localStatus).toBe('CONFIRM_PENDING');
    expect(store.items.size).toBe(1);
    expect(store.movements.size).toBe(1);
    const payload = mockApi.confirmReceipt.mock.calls[0][2];

    mockApi.confirmReceipt.mockResolvedValueOnce(confirmedDetail());
    const retried = await service.retryConfirmation(HOUSEHOLD, 'r1');

    expect(retried.localStatus).toBe('CONFIRMED');
    expect(mockApi.confirmReceipt).toHaveBeenCalledTimes(2);
    expect(mockApi.confirmReceipt.mock.calls[1][2]).toEqual(payload);
    expect(store.items.size).toBe(1);
    expect(store.movements.size).toBe(1);
    expect(repo.getReceipt(HOUSEHOLD, 'r1')?.pendingConfirmation).toBe(false);
  });

  it('marca ERROR visible si el servidor rechaza la confirmación sin duplicar lotes', async () => {
    const store = new MemoryInventoryStore();
    store.addHousehold(HOUSEHOLD);
    store.products.set(PRODUCT.id, PRODUCT);
    const { service, repo, api: mockApi } = makeService({ store });
    repo.seedReceiptWithLines(receipt(), [line()]);
    mockApi.confirmReceipt.mockRejectedValue(new ApiError({ status: 400, code: 'validation' }));

    const result = await service.confirmReceipt(HOUSEHOLD, 'r1', draftFor());

    expect(result.synced).toBe(false);
    expect(result.receipt).toMatchObject({
      localStatus: 'ERROR',
      errorReason: 'validation',
      pendingConfirmation: false,
      serverStatus: 'PENDING_REVIEW',
    });
    expect(store.items.size).toBe(1);
    expect(store.movements.size).toBe(1);

    await service.syncPending(HOUSEHOLD);
    await service.retryConfirmation(HOUSEHOLD, 'r1');

    expect(mockApi.confirmReceipt).toHaveBeenCalledTimes(1);
    expect(store.items.size).toBe(1);
    expect(store.movements.size).toBe(1);
    expect(repo.getReceipt(HOUSEHOLD, 'r1')?.localStatus).toBe('ERROR');
  });

  it('revierte la transacción local si una línea no es convertible a la unidad del producto', async () => {
    const store = new MemoryInventoryStore();
    store.addHousehold(HOUSEHOLD);
    store.products.set(PRODUCT.id, PRODUCT);
    const { service, repo } = makeService({ store });
    repo.seedReceiptWithLines(receipt(), [line()]);
    const invalid = draftFor({
      lines: [{ ...draftFor().lines[0], quantityMilli: 1500, unit: 'KG' }],
    });

    await expect(service.confirmReceipt(HOUSEHOLD, 'r1', invalid)).rejects.toMatchObject({
      code: 'validation',
    });

    expect(store.items.size).toBe(0);
    expect(store.movements.size).toBe(0);
    expect(store.products.size).toBe(1);
    expect(repo.getReceipt(HOUSEHOLD, 'r1')).toMatchObject({
      localStatus: 'PENDING_REVIEW',
      pendingConfirmation: false,
    });
    expect(repo.listLines('r1')[0].lotId).toBeNull();
  });

  it('convierte cantidades exactas G/KG y ML/L al confirmar', () => {
    expect(convertQuantityToUnit(500_000, 'G', 'KG')).toBe(500);
    expect(convertQuantityToUnit(250_000, 'ML', 'L')).toBe(250);
  });
});
