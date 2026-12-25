import { isFoodGroup, type FoodGroup } from '@/src/features/catalog/domain/catalog';
import {
  calculateExpiry,
  isValidIsoCalendarDate,
} from '@/src/features/inventory/domain/expiry/expiry';
import {
  formatMilliToQuantity,
  parseQuantityToMilli,
} from '@/src/features/inventory/domain/quantity';
import {
  isLocation,
  isUnit,
  type ExpiryCatalogLookup,
  type ExpirySource,
  type Location,
  type Product,
  type Unit,
} from '@/src/features/inventory/domain/types';
import { isReasonableIsoDate, isValidIsoDate } from '@/src/features/inventory/domain/validation';
import { centsToPlainDecimal, parseMoneyTextToCents } from './money';
import { convertQuantityToUnit } from './quantityConversion';
import type { Receipt, ReceiptLine } from './types';

export interface ReceiptExpiryContext {
  nowIso: string;
  timezone: string;
  products: readonly Product[];
  catalog: ExpiryCatalogLookup;
}

export interface ReviewContext extends ReceiptExpiryContext {
  /** Hoy en la zona horaria del hogar (`YYYY-MM-DD`). */
  today: string;
}

export interface ReceiptReviewLineForm {
  id: string;
  rawText: string | null;
  parsedName: string;
  quantity: string;
  unit: Unit;
  unitPrice: string;
  totalPrice: string;
  matchedProductId: string | null;
  newProductId: string | null;
  newProductCatalogFoodId: string | null;
  newProductFoodGroup: FoodGroup | null;
  location: Location;
  printedExpiry: string;
  expiresOn: string;
  expirySource: ExpirySource | null;
}

export interface ReceiptReviewForm {
  storeId: string | null;
  storeName: string;
  purchasedAt: string;
  total: string;
  lines: ReceiptReviewLineForm[];
}

export type ReviewTopField = 'store' | 'purchasedAt' | 'total' | 'lines';
export type ReviewLineField =
  | 'parsedName'
  | 'quantity'
  | 'unit'
  | 'unitPrice'
  | 'totalPrice'
  | 'product'
  | 'location'
  | 'printedExpiry'
  | 'expiresOn';

export interface ReviewFormErrors {
  store?: string;
  purchasedAt?: string;
  total?: string;
  lines?: string;
  lineErrors: Record<string, Partial<Record<ReviewLineField, string>>>;
}

export interface ReviewDraftLine {
  id: string;
  rawText: string | null;
  parsedName: string;
  quantityMilli: number;
  unit: Unit;
  unitPriceCents: number | null;
  totalPriceCents: number;
  matchedProductId: string | null;
  newProductId: string | null;
  newProductCatalogFoodId: string | null;
  newProductFoodGroup: FoodGroup | null;
  location: Location;
  printedExpiry: string | null;
  expiresOn: string | null;
  expirySource: ExpirySource | null;
}

export interface ReviewDraft {
  storeId: string | null;
  storeName: string | null;
  purchasedAt: string | null;
  totalCents: number | null;
  lines: ReviewDraftLine[];
}

function trimmedOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function lineProductScope(
  line: Pick<
    ReceiptReviewLineForm,
    'matchedProductId' | 'newProductId' | 'newProductCatalogFoodId' | 'newProductFoodGroup'
  >,
  products: readonly Product[],
): { catalogFoodId: string | null; foodGroup: FoodGroup | null } {
  if (line.matchedProductId !== null) {
    const product = products.find(
      (candidate) => candidate.id === line.matchedProductId && candidate.deletedAt === null,
    );
    if (product) {
      return { catalogFoodId: product.catalogFoodId, foodGroup: product.foodGroup };
    }
    return { catalogFoodId: null, foodGroup: null };
  }
  if (line.newProductId !== null) {
    return {
      catalogFoodId: line.newProductCatalogFoodId,
      foodGroup: line.newProductFoodGroup,
    };
  }
  return { catalogFoodId: null, foodGroup: null };
}

/**
 * Calcula la caducidad de una línea revisada con el mismo motor de inventario:
 * estado SEALED, ingrediente, fecha de compra del ticket y fecha impresa si existe.
 */
export function calculateReviewLineExpiry(
  line: ReceiptReviewLineForm,
  purchasedAt: string,
  context: ReceiptExpiryContext,
): { expiresOn: string | null; expirySource: ExpirySource | null } {
  const scope = lineProductScope(line, context.products);
  const purchasedOn = isValidIsoCalendarDate(purchasedAt.trim()) ? purchasedAt.trim() : null;
  const printedExpiry = isValidIsoCalendarDate(line.printedExpiry.trim())
    ? line.printedExpiry.trim()
    : null;
  const calculation = calculateExpiry(
    {
      kind: 'INGREDIENT',
      state: 'SEALED',
      location: line.location,
      catalogFoodId: scope.catalogFoodId,
      foodGroup: scope.foodGroup,
      purchasedOn,
      printedExpiry,
      createdAt: context.nowIso,
      locationSince: context.nowIso,
      openedAt: null,
      thawedAt: null,
    },
    context.catalog,
    context.timezone,
  );
  return calculation.status === 'calculated'
    ? { expiresOn: calculation.expiresOn, expirySource: calculation.expirySource }
    : { expiresOn: null, expirySource: null };
}

/** Recalcula la caducidad de una línea salvo que el usuario la haya forzado (USER). */
export function recalculateReviewLineExpiry(
  line: ReceiptReviewLineForm,
  purchasedAt: string,
  context: ReceiptExpiryContext,
): ReceiptReviewLineForm {
  if (line.expirySource === 'USER') {
    return line;
  }
  const calculated = calculateReviewLineExpiry(line, purchasedAt, context);
  return {
    ...line,
    expiresOn: calculated.expiresOn ?? '',
    expirySource: calculated.expirySource,
  };
}

export function recalculateReviewFormExpiries(
  form: ReceiptReviewForm,
  context: ReceiptExpiryContext,
): ReceiptReviewForm {
  return {
    ...form,
    lines: form.lines.map((line) => recalculateReviewLineExpiry(line, form.purchasedAt, context)),
  };
}

export function formFromReceipt(
  receipt: Receipt,
  lines: readonly ReceiptLine[],
  context: ReceiptExpiryContext,
): ReceiptReviewForm {
  const form: ReceiptReviewForm = {
    storeId: receipt.storeId,
    storeName: receipt.storeName ?? '',
    purchasedAt: receipt.purchasedAt ?? '',
    total: receipt.totalCents === null ? '' : centsToPlainDecimal(receipt.totalCents),
    lines: lines
      .slice()
      .sort((left, right) => left.lineNo - right.lineNo)
      .map((line) => ({
        id: line.id,
        rawText: line.rawText,
        parsedName: line.parsedName,
        quantity: formatMilliToQuantity(line.quantityMilli),
        unit: line.unit,
        unitPrice: line.unitPriceCents === null ? '' : centsToPlainDecimal(line.unitPriceCents),
        totalPrice: centsToPlainDecimal(line.totalPriceCents),
        matchedProductId: line.matchedProductId,
        newProductId: line.newProductId,
        newProductCatalogFoodId: line.newProductCatalogFoodId,
        newProductFoodGroup: line.newProductFoodGroup,
        location: line.location,
        printedExpiry: line.printedExpiry ?? '',
        expiresOn: line.expiresOn ?? '',
        expirySource: line.expirySource,
      })),
  };
  return recalculateReviewFormExpiries(form, context);
}

export interface DraftParseResult {
  draft: ReviewDraft | null;
  errors: ReviewFormErrors;
}

function lineErrorsFor(
  errors: ReviewFormErrors,
  lineId: string,
): Partial<Record<ReviewLineField, string>> {
  let lineErrors = errors.lineErrors[lineId];
  if (!lineErrors) {
    lineErrors = {};
    errors.lineErrors[lineId] = lineErrors;
  }
  return lineErrors;
}

/**
 * Convierte el formulario a valores persistibles (céntimos/milésimas). Solo
 * bloquea la conversión por errores de formato numérico o de enumerados; las
 * ausencias semánticas (producto, caducidad, tienda) se permiten en borradores.
 */
export function parseReviewFormForDraft(form: ReceiptReviewForm): DraftParseResult {
  const errors: ReviewFormErrors = { lineErrors: {} };

  const totalTrimmed = form.total.trim();
  let totalCents: number | null = null;
  if (totalTrimmed.length > 0) {
    const parsed = parseMoneyTextToCents(totalTrimmed);
    if (parsed === null || parsed <= 0) {
      errors.total = 'receipts.validation.totalInvalid';
    } else {
      totalCents = parsed;
    }
  }

  const draftLines: ReviewDraftLine[] = [];
  for (const line of form.lines) {
    const lineErrors = lineErrorsFor(errors, line.id);
    const quantityMilli = parseQuantityToMilli(line.quantity);
    if (quantityMilli === null) {
      lineErrors.quantity = 'receipts.validation.quantityInvalid';
    }
    const totalParsed = parseMoneyTextToCents(line.totalPrice);
    if (totalParsed === null || totalParsed <= 0) {
      lineErrors.totalPrice = 'receipts.validation.totalPriceInvalid';
    }
    const unitPriceTrimmed = line.unitPrice.trim();
    let unitPriceCents: number | null = null;
    if (unitPriceTrimmed.length > 0) {
      const parsed = parseMoneyTextToCents(unitPriceTrimmed);
      if (parsed === null) {
        lineErrors.unitPrice = 'receipts.validation.unitPriceInvalid';
      } else {
        unitPriceCents = parsed;
      }
    }
    if (!isUnit(line.unit)) {
      lineErrors.unit = 'receipts.validation.unitInvalid';
    }
    if (!isLocation(line.location)) {
      lineErrors.location = 'receipts.validation.locationRequired';
    }
    if (quantityMilli === null || totalParsed === null || totalParsed <= 0) {
      continue;
    }
    draftLines.push({
      id: line.id,
      rawText: line.rawText,
      parsedName: line.parsedName.trim(),
      quantityMilli,
      unit: line.unit,
      unitPriceCents,
      totalPriceCents: totalParsed,
      matchedProductId: trimmedOrNull(line.matchedProductId ?? ''),
      newProductId: trimmedOrNull(line.newProductId ?? ''),
      newProductCatalogFoodId: trimmedOrNull(line.newProductCatalogFoodId ?? ''),
      newProductFoodGroup: isFoodGroup(line.newProductFoodGroup) ? line.newProductFoodGroup : null,
      location: line.location,
      printedExpiry: trimmedOrNull(line.printedExpiry),
      expiresOn: trimmedOrNull(line.expiresOn),
      expirySource: line.expirySource,
    });
  }

  const hasErrors =
    errors.total !== undefined ||
    Object.values(errors.lineErrors).some((lineErrors) => Object.keys(lineErrors).length > 0);
  if (hasErrors || draftLines.length !== form.lines.length) {
    return { draft: null, errors };
  }

  return {
    draft: {
      storeId: trimmedOrNull(form.storeId ?? ''),
      storeName: trimmedOrNull(form.storeName),
      purchasedAt: trimmedOrNull(form.purchasedAt),
      totalCents,
      lines: draftLines,
    },
    errors,
  };
}

export interface ReviewValidationResult {
  valid: boolean;
  errors: ReviewFormErrors;
}

export function hasReviewErrors(errors: ReviewFormErrors): boolean {
  return (
    errors.store !== undefined ||
    errors.purchasedAt !== undefined ||
    errors.total !== undefined ||
    errors.lines !== undefined ||
    Object.values(errors.lineErrors).some((lineErrors) => Object.keys(lineErrors).length > 0)
  );
}

/** Validación completa antes de confirmar (no solo sintaxis del borrador). */
export function validateReviewForm(
  form: ReceiptReviewForm,
  context: ReviewContext,
): ReviewValidationResult {
  const parsed = parseReviewFormForDraft(form);
  if (!parsed.draft) {
    return { valid: false, errors: parsed.errors };
  }
  const draft = parsed.draft;
  const errors: ReviewFormErrors = { lineErrors: {} };

  if (draft.storeId === null && draft.storeName === null) {
    errors.store = 'receipts.validation.storeRequired';
  } else if (draft.storeId === null && draft.storeName !== null && draft.storeName.length > 120) {
    errors.store = 'receipts.validation.storeNameLength';
  }

  if (draft.purchasedAt === null) {
    errors.purchasedAt = 'receipts.validation.dateRequired';
  } else if (!isValidIsoDate(draft.purchasedAt) || draft.purchasedAt < '2000-01-01') {
    errors.purchasedAt = 'receipts.validation.dateInvalid';
  } else if (draft.purchasedAt > context.today) {
    errors.purchasedAt = 'receipts.validation.dateFuture';
  }

  if (draft.totalCents === null) {
    errors.total = 'receipts.validation.totalRequired';
  } else if (draft.totalCents <= 0) {
    errors.total = 'receipts.validation.totalInvalid';
  }

  if (draft.lines.length === 0) {
    errors.lines = 'receipts.validation.linesRequired';
  }

  const purchasedAtValid =
    draft.purchasedAt !== null &&
    isValidIsoDate(draft.purchasedAt) &&
    draft.purchasedAt >= '2000-01-01' &&
    draft.purchasedAt <= context.today;

  for (const line of draft.lines) {
    const lineErrors: Partial<Record<ReviewLineField, string>> = {};
    if (line.parsedName.length === 0) {
      lineErrors.parsedName = 'receipts.validation.nameRequired';
    } else if (line.parsedName.length > 200) {
      lineErrors.parsedName = 'receipts.validation.nameTooLong';
    }

    if (line.matchedProductId !== null && line.newProductId !== null) {
      lineErrors.product = 'receipts.validation.productInvalid';
    } else if (line.matchedProductId !== null) {
      const product = context.products.find(
        (candidate) => candidate.id === line.matchedProductId && candidate.deletedAt === null,
      );
      if (!product) {
        lineErrors.product = 'receipts.validation.productNotFound';
      } else if (
        convertQuantityToUnit(line.quantityMilli, line.unit, product.defaultUnit) === null
      ) {
        lineErrors.unit = 'receipts.validation.unitIncompatible';
      }
    } else if (line.newProductId !== null) {
      if (line.parsedName.length > 120 && lineErrors.parsedName === undefined) {
        lineErrors.parsedName = 'receipts.validation.productNameTooLong';
      }
    } else {
      lineErrors.product = 'receipts.validation.productRequired';
    }

    if (!isLocation(line.location)) {
      lineErrors.location = 'receipts.validation.locationRequired';
    }

    if (line.printedExpiry !== null && !isReasonableIsoDate(line.printedExpiry, context.today)) {
      lineErrors.printedExpiry = 'receipts.validation.printedExpiryInvalid';
    }

    if (line.expiresOn === null) {
      lineErrors.expiresOn = 'receipts.validation.expiryRequired';
    } else if (!isReasonableIsoDate(line.expiresOn, context.today)) {
      lineErrors.expiresOn = 'receipts.validation.expiryInvalid';
    } else if (line.expirySource === null) {
      lineErrors.expiresOn = 'receipts.validation.expiryInvalid';
    } else if (purchasedAtValid && line.expiresOn < draft.purchasedAt!) {
      lineErrors.expiresOn = 'receipts.validation.expiresBeforePurchased';
    }

    if (Object.keys(lineErrors).length > 0) {
      errors.lineErrors[line.id] = lineErrors;
    }
  }

  return { valid: !hasReviewErrors(errors), errors };
}

export function applyDraftToReceipt(
  existing: Receipt,
  draft: ReviewDraft,
  nowIso: string,
): Receipt {
  return {
    ...existing,
    storeId: draft.storeId,
    storeName: draft.storeName,
    purchasedAt: draft.purchasedAt,
    totalCents: draft.totalCents,
    localStatus: 'PENDING_REVIEW',
    serverStatus: existing.serverStatus ?? 'PENDING_REVIEW',
    errorReason: null,
    localDirty: true,
    updatedAt: nowIso,
  };
}

export function buildReceiptLinesFromDraft(
  draft: ReviewDraft,
  receiptId: string,
  existingLines: readonly ReceiptLine[],
  nowIso: string,
): ReceiptLine[] {
  const existingById = new Map(existingLines.map((line) => [line.id, line]));
  return draft.lines.map((line, index) => {
    const existing = existingById.get(line.id);
    const newProductId = line.matchedProductId !== null ? null : line.newProductId;
    return {
      id: line.id,
      receiptId,
      lineNo: index + 1,
      rawText: line.rawText,
      parsedName: line.parsedName,
      quantityMilli: line.quantityMilli,
      unit: line.unit,
      unitPriceCents: line.unitPriceCents,
      totalPriceCents: line.totalPriceCents,
      matchedProductId: newProductId === null ? line.matchedProductId : null,
      newProductId,
      newProductCatalogFoodId: newProductId === null ? null : line.newProductCatalogFoodId,
      newProductFoodGroup: newProductId === null ? null : line.newProductFoodGroup,
      location: line.location,
      printedExpiry: line.printedExpiry,
      expiresOn: line.expiresOn,
      expirySource: line.expirySource,
      // Un borrador en revisión aún no tiene lote; si se conserva una línea
      // ya confirmada, no se pierden sus UUID de lote/movimiento.
      lotId: existing?.lotId ?? null,
      movementId: existing?.movementId ?? null,
      lotQuantityMilli: existing?.lotQuantityMilli ?? null,
      lotUnit: existing?.lotUnit ?? null,
      createdAt: existing?.createdAt ?? nowIso,
      updatedAt: nowIso,
    };
  });
}
