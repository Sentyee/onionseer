import type { FoodCatalogEntry, ShelfLifeRule } from '@/src/features/catalog/domain/catalog';
import { isValidIsoCalendarDate } from '@/src/features/inventory/domain/expiry/expiry';
import type { ExpiryCatalogLookup, Product } from '@/src/features/inventory/domain/types';
import {
  centsToPlainDecimal,
  formatCents,
  parseApiMoneyToCents,
  parseMoneyTextToCents,
} from '@/src/features/receipts/domain/money';
import { convertQuantityToUnit } from '@/src/features/receipts/domain/quantityConversion';
import {
  buildConfirmPayload,
  buildUpdatePayload,
  parseReceiptDetail,
  parseReceiptPage,
  parseStoresResponse,
} from '@/src/features/receipts/domain/receiptApi';
import {
  mapRemoteDetailToLocal,
  mapStoreDtoToLocal,
} from '@/src/features/receipts/domain/receiptMapping';
import {
  applyDraftToReceipt,
  buildReceiptLinesFromDraft,
  calculateReviewLineExpiry,
  formFromReceipt,
  parseReviewFormForDraft,
  recalculateReviewFormExpiries,
  validateReviewForm,
  type ReceiptReviewForm,
  type ReceiptReviewLineForm,
  type ReviewContext,
} from '@/src/features/receipts/domain/review';
import { normalizeStoreName } from '@/src/features/receipts/domain/stores';
import type { Receipt, ReceiptLine } from '@/src/features/receipts/domain/types';

const HOUSEHOLD = '11111111-1111-4111-8111-111111111111';
const NOW = '2026-12-03T10:00:00.000Z';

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

const CATALOG: ExpiryCatalogLookup = {
  getFood: (foodId) => (foodId === FOOD_LECHE.id ? FOOD_LECHE : null),
  listRules: () => [RULE_LECHE],
};

function product(overrides: Partial<Product> = {}): Product {
  return {
    id: 'p-leche',
    householdId: HOUSEHOLD,
    catalogFoodId: FOOD_LECHE.id,
    name: 'Leche',
    barcode: null,
    foodGroup: 'LACTEO',
    defaultUnit: 'L',
    isPriority: false,
    minQuantityMilli: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    deletedAt: null,
    syncStatus: 'SYNCED',
    localRevision: 0,
    rejectedReason: null,
    everSynced: true,
    ...overrides,
  };
}

function receipt(overrides: Partial<Receipt> = {}): Receipt {
  return {
    id: 'r1',
    householdId: HOUSEHOLD,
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

function formLine(overrides: Partial<ReceiptReviewLineForm> = {}): ReceiptReviewLineForm {
  return {
    id: 'l1',
    rawText: 'LECHE 2,00',
    parsedName: 'Leche',
    quantity: '2',
    unit: 'L',
    unitPrice: '1.00',
    totalPrice: '2.00',
    matchedProductId: 'p-leche',
    newProductId: null,
    newProductCatalogFoodId: null,
    newProductFoodGroup: null,
    location: 'FRIDGE',
    printedExpiry: '',
    expiresOn: '',
    expirySource: null,
    ...overrides,
  };
}

function form(overrides: Partial<ReceiptReviewForm> = {}): ReceiptReviewForm {
  return {
    storeId: 's1',
    storeName: 'Carrefour',
    purchasedAt: '2026-12-01',
    total: '2.00',
    lines: [formLine()],
    ...overrides,
  };
}

const EXPIRY_CONTEXT = {
  nowIso: NOW,
  timezone: 'Europe/Madrid',
  products: [product()],
  catalog: CATALOG,
};
const REVIEW_CONTEXT: ReviewContext = { ...EXPIRY_CONTEXT, today: '2026-12-03' };

describe('dinero y cantidades de tickets', () => {
  it('convierte importes de texto y API a céntimos y formatea sin coma flotante', () => {
    expect(parseMoneyTextToCents('1,40')).toBe(140);
    expect(parseMoneyTextToCents('6.8')).toBe(680);
    expect(parseMoneyTextToCents(' 2 ')).toBe(200);
    expect(parseMoneyTextToCents('0')).toBe(0);
    expect(parseMoneyTextToCents('1,234')).toBeNull();
    expect(parseMoneyTextToCents('-1')).toBeNull();
    expect(parseMoneyTextToCents('123456789')).toBeNull();
    expect(parseApiMoneyToCents(8.93)).toBe(893);
    expect(parseApiMoneyToCents('8.90')).toBe(890);
    expect(parseApiMoneyToCents(null)).toBeNull();
    expect(() => parseApiMoneyToCents('abc')).toThrow();
    expect(centsToPlainDecimal(893)).toBe('8.93');
    expect(centsToPlainDecimal(5)).toBe('0.05');
    expect(formatCents(893, 'es')).toBe('8,93');
    expect(formatCents(893, 'en')).toBe('8.93');
  });

  it('convierte cantidades solo en conversiones exactas', () => {
    expect(convertQuantityToUnit(1500, 'KG', 'KG')).toBe(1500);
    expect(convertQuantityToUnit(500_000, 'G', 'KG')).toBe(500);
    expect(convertQuantityToUnit(1500, 'KG', 'G')).toBe(1_500_000);
    expect(convertQuantityToUnit(250_000, 'ML', 'L')).toBe(250);
    expect(convertQuantityToUnit(750, 'L', 'ML')).toBe(750_000);
    expect(convertQuantityToUnit(150_500, 'G', 'KG')).toBeNull();
    expect(convertQuantityToUnit(1000, 'UNIT', 'KG')).toBeNull();
    expect(convertQuantityToUnit(0, 'G', 'KG')).toBeNull();
  });
});

describe('revisión de tickets: formulario, caducidad y validaciones', () => {
  it('convierte el borrador local en formulario y calcula la caducidad con reglas', () => {
    const result = formFromReceipt(
      receipt(),
      [
        line(),
        line({
          id: 'l2',
          lineNo: 2,
          matchedProductId: null,
          newProductId: 'np1',
          parsedName: 'Jabón',
          quantityMilli: 1000,
          unit: 'UNIT',
          unitPriceCents: null,
          totalPriceCents: 140,
          location: 'PANTRY',
        }),
      ],
      EXPIRY_CONTEXT,
    );
    expect(result.storeId).toBe('s1');
    expect(result.total).toBe('2.00');
    expect(result.lines[0]).toMatchObject({
      quantity: '2',
      unitPrice: '1.00',
      totalPrice: '2.00',
      expiresOn: '2026-12-08',
      expirySource: 'RULE',
    });
    expect(result.lines[1]).toMatchObject({
      matchedProductId: null,
      newProductId: 'np1',
      unitPrice: '',
      expiresOn: '',
      expirySource: null,
    });
  });

  it('respeta la fecha impresa y la fecha forzada por el usuario al recalcular', () => {
    const printed = calculateReviewLineExpiry(
      formLine({ printedExpiry: '2026-12-05' }),
      '2026-12-01',
      EXPIRY_CONTEXT,
    );
    expect(printed).toEqual({ expiresOn: '2026-12-05', expirySource: 'PRINTED' });

    const current = form({
      lines: [
        formLine({ expiresOn: '2026-12-08', expirySource: 'RULE' }),
        formLine({ id: 'l2', expiresOn: '2026-12-30', expirySource: 'USER' }),
      ],
    });
    const moved = recalculateReviewFormExpiries(
      { ...current, purchasedAt: '2026-12-02' },
      EXPIRY_CONTEXT,
    );
    expect(moved.lines[0]).toMatchObject({ expiresOn: '2026-12-09', expirySource: 'RULE' });
    expect(moved.lines[1]).toMatchObject({ expiresOn: '2026-12-30', expirySource: 'USER' });
  });

  it('parsea valores numéricos para guardar borradores y permite ausencias semánticas', () => {
    const incomplete = form({
      storeId: null,
      storeName: '',
      purchasedAt: '',
      total: '',
      lines: [formLine({ matchedProductId: null, newProductId: null, expiresOn: '' })],
    });
    const parsed = parseReviewFormForDraft(incomplete);
    expect(parsed.draft).not.toBeNull();
    expect(parsed.draft?.storeId).toBeNull();
    expect(parsed.draft?.totalCents).toBeNull();
    expect(parsed.draft?.lines[0].matchedProductId).toBeNull();

    const invalid = parseReviewFormForDraft(
      form({
        total: '0',
        lines: [
          formLine({
            quantity: 'abc',
            totalPrice: '1,234',
            unitPrice: '-2',
          }),
        ],
      }),
    );
    expect(invalid.draft).toBeNull();
    expect(invalid.errors.total).toBe('receipts.validation.totalInvalid');
    expect(invalid.errors.lineErrors.l1?.quantity).toBe('receipts.validation.quantityInvalid');
    expect(invalid.errors.lineErrors.l1?.totalPrice).toBe('receipts.validation.totalPriceInvalid');
    expect(invalid.errors.lineErrors.l1?.unitPrice).toBe('receipts.validation.unitPriceInvalid');
  });

  it('valida una revisión completa y bloquea errores de campos, producto, unidad y caducidad', () => {
    const ready = recalculateReviewFormExpiries(form(), EXPIRY_CONTEXT);
    expect(validateReviewForm(ready, REVIEW_CONTEXT)).toEqual({
      valid: true,
      errors: { lineErrors: {} },
    });

    const empty = validateReviewForm(
      form({
        storeId: null,
        storeName: ' ',
        purchasedAt: '',
        total: '',
        lines: [],
      }),
      REVIEW_CONTEXT,
    );
    expect(empty.valid).toBe(false);
    expect(empty.errors.store).toBe('receipts.validation.storeRequired');
    expect(empty.errors.purchasedAt).toBe('receipts.validation.dateRequired');
    expect(empty.errors.total).toBe('receipts.validation.totalRequired');
    expect(empty.errors.lines).toBe('receipts.validation.linesRequired');

    const future = validateReviewForm({ ...ready, purchasedAt: '2026-12-04' }, REVIEW_CONTEXT);
    expect(future.errors.purchasedAt).toBe('receipts.validation.dateFuture');

    const badLine = validateReviewForm(
      form({
        lines: [
          formLine({
            parsedName: '',
            unit: 'UNIT',
            expiresOn: '',
            printedExpiry: '2026-13-40',
          }),
        ],
      }),
      REVIEW_CONTEXT,
    );
    expect(badLine.valid).toBe(false);
    expect(badLine.errors.lineErrors.l1).toMatchObject({
      parsedName: 'receipts.validation.nameRequired',
      unit: 'receipts.validation.unitIncompatible',
      printedExpiry: 'receipts.validation.printedExpiryInvalid',
      expiresOn: 'receipts.validation.expiryRequired',
    });

    const beforePurchase = validateReviewForm(
      form({
        lines: [
          formLine({
            expiresOn: '2026-11-30',
            expirySource: 'USER',
          }),
        ],
      }),
      REVIEW_CONTEXT,
    );
    expect(beforePurchase.errors.lineErrors.l1?.expiresOn).toBe(
      'receipts.validation.expiresBeforePurchased',
    );

    const missingProduct = validateReviewForm(
      form({ lines: [formLine({ matchedProductId: null, newProductId: null })] }),
      REVIEW_CONTEXT,
    );
    expect(missingProduct.errors.lineErrors.l1?.product).toBe(
      'receipts.validation.productRequired',
    );

    const newProduct = validateReviewForm(
      form({
        lines: [
          formLine({
            matchedProductId: null,
            newProductId: 'np1',
            parsedName: 'Jabón',
            quantity: '1',
            unit: 'UNIT',
            expiresOn: '',
          }),
        ],
      }),
      REVIEW_CONTEXT,
    );
    expect(newProduct.errors.lineErrors.l1?.expiresOn).toBe('receipts.validation.expiryRequired');

    const manualNew = validateReviewForm(
      form({
        lines: [
          formLine({
            matchedProductId: null,
            newProductId: 'np1',
            parsedName: 'Jabón',
            quantity: '1',
            unit: 'UNIT',
            expiresOn: '2026-12-20',
            expirySource: 'USER',
          }),
        ],
      }),
      REVIEW_CONTEXT,
    );
    expect(manualNew.valid).toBe(true);
  });

  it('aplica la revisión al ticket local y conserva metadatos por línea', () => {
    const existing = receipt();
    const existingLines = [line({ location: 'FREEZER', createdAt: '2026-12-01T00:00:00.000Z' })];
    const draft = parseReviewFormForDraft(
      recalculateReviewFormExpiries(form({ total: '3.00' }), EXPIRY_CONTEXT),
    ).draft!;
    const updated = applyDraftToReceipt(existing, draft, '2026-12-03T11:00:00.000Z');
    expect(updated).toMatchObject({
      storeId: 's1',
      purchasedAt: '2026-12-01',
      totalCents: 300,
      localStatus: 'PENDING_REVIEW',
      localDirty: true,
      updatedAt: '2026-12-03T11:00:00.000Z',
    });
    const newLines = buildReceiptLinesFromDraft(
      draft,
      existing.id,
      existingLines,
      '2026-12-03T11:00:00.000Z',
    );
    expect(newLines[0]).toMatchObject({
      lineNo: 1,
      quantityMilli: 2000,
      totalPriceCents: 200,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-03T11:00:00.000Z',
      expiresOn: '2026-12-08',
      expirySource: 'RULE',
    });
  });
});

describe('API de tickets: parsers y payload de actualización', () => {
  const detailBody = {
    id: 'r1',
    storeId: 's1',
    storeName: 'Carrefour',
    purchasedAt: '2026-12-02',
    total: 8.93,
    rawOcrText: 'texto',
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
        rawText: 'PANECILLO 0,64',
        parsedName: 'Panecillo',
        quantity: 2,
        unit: 'UNIT',
        unitPrice: 0.32,
        totalPrice: '0.64',
        matchedProductId: null,
      },
    ],
  };

  it('parsea tiendas, páginas y detalle con céntimos y milésimas', () => {
    expect(parseStoresResponse([{ id: 's1', name: 'Carrefour', createdAt: NOW }])).toEqual([
      { id: 's1', name: 'Carrefour', createdAt: NOW },
    ]);
    const page = parseReceiptPage({
      content: [
        {
          id: 'r1',
          storeId: 's1',
          storeName: 'Carrefour',
          purchasedAt: '2026-12-02',
          total: 8.93,
          status: 'CONFIRMED',
          parserKey: 'CARREFOUR',
          createdAt: NOW,
          updatedAt: NOW,
          confirmedAt: NOW,
        },
      ],
      totalPages: 1,
    });
    expect(page).toMatchObject({
      page: 0,
      size: 1,
      totalElements: 1,
      totalPages: 1,
      content: [{ totalCents: 893, status: 'CONFIRMED' }],
    });
    const detail = parseReceiptDetail(detailBody);
    expect(detail.totalCents).toBe(893);
    expect(detail.lines[0]).toMatchObject({
      quantityMilli: 2000,
      unitPriceCents: 32,
      totalPriceCents: 64,
    });
    expect(() => parseReceiptDetail({ ...detailBody, status: 'OTRO' })).toThrow();
    expect(() =>
      parseReceiptDetail({ ...detailBody, lines: [{ ...detailBody.lines[0], quantity: -1 }] }),
    ).toThrow();
  });

  it('construye el confirm solo cuando la línea ya tiene lote, movimiento y caducidad', () => {
    const receiptForConfirm = receipt({ storeId: 's1', storeName: 'Carrefour' });
    expect(buildConfirmPayload(receiptForConfirm, [line()])).toBeNull();

    const payload = buildConfirmPayload(receiptForConfirm, [
      line({
        lotId: 'lot-1',
        movementId: 'mv-1',
        lotQuantityMilli: 1500,
        lotUnit: 'KG',
        expiresOn: '2026-12-20',
        expirySource: 'USER',
        quantityMilli: 1500,
        unit: 'KG',
      }),
    ]);
    expect(payload).toEqual({
      storeId: 's1',
      purchasedAt: '2026-12-01',
      total: '2.00',
      lines: [
        {
          id: 'l1',
          rawText: 'LECHE 2,00',
          parsedName: 'Leche',
          quantity: '1.5',
          unit: 'KG',
          unitPrice: '1.00',
          totalPrice: '2.00',
          product: { productId: 'p-leche' },
          lot: {
            id: 'lot-1',
            location: 'FRIDGE',
            state: 'SEALED',
            purchasedOn: '2026-12-01',
            printedExpiry: null,
            expiresOn: '2026-12-20',
            expirySource: 'USER',
            quantity: '1.5',
            unit: 'KG',
            movementId: 'mv-1',
          },
        },
      ],
    });
  });

  it('mapea detalle remoto a local conservando revisión y tienda normalizada', () => {
    const detail = parseReceiptDetail(detailBody);
    const existing = receipt({ localDirty: true });
    const existingLines = [
      line({
        id: 'l1',
        matchedProductId: null,
        newProductId: 'np1',
        location: 'FREEZER',
        expiresOn: '2026-12-20',
        expirySource: 'USER',
      }),
    ];
    const mapped = mapRemoteDetailToLocal(HOUSEHOLD, detail, existing, existingLines);
    expect(mapped.receipt).toMatchObject({
      id: 'r1',
      localStatus: 'PENDING_REVIEW',
      serverStatus: 'PENDING_REVIEW',
      localDirty: false,
      totalCents: 893,
    });
    expect(mapped.lines[0]).toMatchObject({
      id: 'l1',
      newProductId: 'np1',
      location: 'FREEZER',
      expiresOn: '2026-12-20',
      expirySource: 'USER',
      quantityMilli: 2000,
      totalPriceCents: 64,
    });
    expect(
      mapStoreDtoToLocal({ id: 's1', name: 'Mercadona, S.A.U.', createdAt: NOW }, HOUSEHOLD)
        .normalizedName,
    ).toBe('mercadona');
    expect(normalizeStoreName('  Carrefour  Las Arenas ')).toBe('carrefour las arenas');
  });

  it('construye el PUT del borrador y devuelve null si no cumple el contrato', () => {
    const payload = buildUpdatePayload(
      receipt({ storeId: null, storeName: ' Carrefour ', totalCents: 893 }),
      [
        line({
          matchedProductId: 'p1',
          quantityMilli: 1500,
          unitPriceCents: null,
          totalPriceCents: 64,
        }),
      ],
    );
    expect(payload).toEqual({
      storeName: 'Carrefour',
      purchasedAt: '2026-12-01',
      total: '8.93',
      lines: [
        {
          id: 'l1',
          rawText: 'LECHE 2,00',
          parsedName: 'Leche',
          quantity: '1.5',
          unit: 'L',
          unitPrice: null,
          totalPrice: '0.64',
          matchedProductId: 'p1',
        },
      ],
    });
    expect(buildUpdatePayload(receipt(), [line({ parsedName: '   ' })])).toBeNull();
    expect(buildUpdatePayload(receipt({ purchasedAt: '2026-02-30' }), [line()])).toBeNull();
    expect(
      buildUpdatePayload(receipt({ storeName: 'x'.repeat(121), storeId: null }), [line()]),
    ).toBeNull();
    expect(isValidIsoCalendarDate('2026-02-29')).toBe(false);
  });
});
