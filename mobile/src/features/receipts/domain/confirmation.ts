import { isFoodGroup, type FoodGroup } from '@/src/features/catalog/domain/catalog';
import { isValidIsoCalendarDate } from '@/src/features/inventory/domain/expiry/expiry';
import { isValidQuantityMilli } from '@/src/features/inventory/domain/quantity';
import {
  isLocation,
  isUnit,
  type ExpiryCatalogLookup,
  type ExpirySource,
  type InventoryItem,
  type InventoryMovement,
  type InventoryStore,
  type Product,
} from '@/src/features/inventory/domain/types';
import { validateProductName } from '@/src/features/inventory/domain/validation';
import { ReceiptError } from './errors';
import { convertQuantityToUnit } from './quantityConversion';
import type { ReviewDraft } from './review';
import type { ReceiptRepository } from './receiptRepository';
import type { Receipt, ReceiptLine } from './types';

const EXPIRY_SOURCES: readonly ExpirySource[] = ['PRINTED', 'RULE', 'USER'];

/** Parte de inventario que necesita la confirmación local dentro de una transacción. */
export type ReceiptConfirmationInventory = Pick<
  InventoryStore,
  'getProduct' | 'saveProduct' | 'saveItem'
>;

export interface ReceiptConfirmationStores {
  receipts: ReceiptRepository;
  inventory: ReceiptConfirmationInventory;
}

/**
 * Transacción local compartida por tickets e inventario. En la app abre una
 * única transacción SQLite con las tablas de ambos módulos; en tests se puede
 * sustituir por una implementación en memoria.
 */
export interface ReceiptConfirmationTransaction {
  run<T>(householdId: string, work: (stores: ReceiptConfirmationStores) => T): T;
}

export interface ReceiptConfirmationContext {
  now(): string;
  newId(): string;
  catalog?: ExpiryCatalogLookup;
}

export interface ConfirmLocallyResult {
  receipt: Receipt;
  lines: ReceiptLine[];
  products: Product[];
  items: InventoryItem[];
  movements: InventoryMovement[];
}

function invalid(key = 'receipts.validation.checkFields'): ReceiptError {
  return new ReceiptError('validation', key);
}

function deriveNewProductFoodGroup(
  catalog: ExpiryCatalogLookup | undefined,
  line: ReviewDraft['lines'][number],
): FoodGroup | null {
  const explicit = line.newProductFoodGroup;
  if (explicit !== null && !isFoodGroup(explicit)) {
    throw invalid('receipts.validation.checkFields');
  }
  if (line.newProductCatalogFoodId !== null) {
    const food = catalog?.getFood(line.newProductCatalogFoodId);
    if (food) {
      if (explicit !== null && explicit !== food.foodGroup) {
        throw invalid('receipts.validation.checkFields');
      }
      return food.foodGroup;
    }
  }
  return explicit;
}

interface PlannedLine {
  line: ReceiptLine;
  item: InventoryItem;
  movement: InventoryMovement;
}

/**
 * Confirma el ticket en local de forma idempotente: valida la revisión,
 * resuelve/crea productos con UUID de cliente, crea un lote INGREDIENTE SEALED
 * por línea con su movimiento ADD (mismos UUID que enviará confirm y sync),
 * guarda las líneas definitivas y deja el ticket en `CONFIRM_PENDING`.
 * Si ya estaba `CONFIRM_PENDING` o `CONFIRMED`, no vuelve a crear nada.
 */
export function confirmReceiptLocally(
  householdId: string,
  receiptId: string,
  draft: ReviewDraft,
  stores: ReceiptConfirmationStores,
  context: ReceiptConfirmationContext,
): ConfirmLocallyResult {
  const existing = stores.receipts.getReceipt(householdId, receiptId);
  if (!existing) {
    throw new ReceiptError('not_found');
  }
  const existingLines = stores.receipts.listLines(receiptId);
  if (existing.localStatus === 'CONFIRMED') {
    return {
      receipt: existing,
      lines: existingLines,
      products: [],
      items: [],
      movements: [],
    };
  }
  if (existing.localStatus === 'CONFIRM_PENDING') {
    return {
      receipt: existing,
      lines: existingLines,
      products: [],
      items: [],
      movements: [],
    };
  }
  if (existing.localStatus === 'PENDING_PARSE' || existing.localStatus === 'ERROR') {
    throw new ReceiptError('not_ready');
  }

  const storeId = draft.storeId?.trim() || null;
  const storeName = draft.storeName?.trim() || null;
  if (storeId === null && storeName === null) {
    throw invalid('receipts.validation.storeRequired');
  }
  if (storeId === null && storeName !== null && storeName.length > 120) {
    throw invalid('receipts.validation.storeNameLength');
  }
  const purchasedAt = draft.purchasedAt?.trim() || null;
  if (purchasedAt === null) {
    throw invalid('receipts.validation.dateRequired');
  }
  if (!isValidIsoCalendarDate(purchasedAt)) {
    throw invalid('receipts.validation.dateInvalid');
  }
  if (draft.totalCents === null) {
    throw invalid('receipts.validation.totalRequired');
  }
  if (!Number.isSafeInteger(draft.totalCents) || draft.totalCents <= 0) {
    throw invalid('receipts.validation.totalInvalid');
  }
  if (draft.lines.length === 0) {
    throw invalid('receipts.validation.linesRequired');
  }

  const now = context.now();
  const existingLineById = new Map(existingLines.map((line) => [line.id, line]));
  const seenLineIds = new Set<string>();
  const productsToSave = new Map<string, Product>();
  const planned: PlannedLine[] = [];

  for (const draftLine of draft.lines) {
    if (seenLineIds.has(draftLine.id)) {
      throw invalid();
    }
    seenLineIds.add(draftLine.id);

    const parsedName = draftLine.parsedName.trim();
    if (parsedName.length === 0) {
      throw invalid('receipts.validation.nameRequired');
    }
    if (parsedName.length > 200) {
      throw invalid('receipts.validation.nameTooLong');
    }
    if (!isValidQuantityMilli(draftLine.quantityMilli)) {
      throw invalid('receipts.validation.quantityInvalid');
    }
    if (!isUnit(draftLine.unit)) {
      throw invalid('receipts.validation.unitInvalid');
    }
    if (!Number.isSafeInteger(draftLine.totalPriceCents) || draftLine.totalPriceCents <= 0) {
      throw invalid('receipts.validation.totalPriceInvalid');
    }
    if (
      draftLine.unitPriceCents !== null &&
      (!Number.isSafeInteger(draftLine.unitPriceCents) || draftLine.unitPriceCents < 0)
    ) {
      throw invalid('receipts.validation.unitPriceInvalid');
    }
    if (!isLocation(draftLine.location)) {
      throw invalid('receipts.validation.locationRequired');
    }
    if (draftLine.printedExpiry !== null && !isValidIsoCalendarDate(draftLine.printedExpiry)) {
      throw invalid('receipts.validation.printedExpiryInvalid');
    }
    if (draftLine.expiresOn === null || !isValidIsoCalendarDate(draftLine.expiresOn)) {
      throw invalid(
        draftLine.expiresOn === null
          ? 'receipts.validation.expiryRequired'
          : 'receipts.validation.expiryInvalid',
      );
    }
    if (draftLine.expirySource === null || !EXPIRY_SOURCES.includes(draftLine.expirySource)) {
      throw invalid('receipts.validation.expiryInvalid');
    }
    if (draftLine.expiresOn < purchasedAt) {
      throw invalid('receipts.validation.expiresBeforePurchased');
    }

    const hasExisting = draftLine.matchedProductId !== null;
    const hasNew = draftLine.newProductId !== null;
    if (hasExisting === hasNew) {
      throw invalid('receipts.validation.productInvalid');
    }

    let product: Product;
    if (hasExisting) {
      const matchedId = draftLine.matchedProductId!;
      const found = stores.inventory.getProduct(householdId, matchedId);
      if (!found || found.deletedAt !== null) {
        throw invalid('receipts.validation.productNotFound');
      }
      product = found;
    } else {
      const newProductId = draftLine.newProductId!;
      const nameError = validateProductName(parsedName);
      if (nameError) {
        throw invalid(
          parsedName.length > 120
            ? 'receipts.validation.productNameTooLong'
            : 'receipts.validation.nameRequired',
        );
      }
      const foodGroup = deriveNewProductFoodGroup(context.catalog, draftLine);
      const current =
        productsToSave.get(newProductId) ?? stores.inventory.getProduct(householdId, newProductId);
      if (current) {
        const updated: Product = {
          ...current,
          catalogFoodId: draftLine.newProductCatalogFoodId,
          name: parsedName,
          barcode: null,
          foodGroup,
          defaultUnit: draftLine.unit,
          isPriority: false,
          minQuantityMilli: null,
          updatedAt: now,
          deletedAt: null,
          syncStatus: 'PENDING_UPSERT',
          localRevision: current.localRevision + 1,
          rejectedReason: null,
        };
        product = updated;
      } else {
        product = {
          id: newProductId,
          householdId,
          catalogFoodId: draftLine.newProductCatalogFoodId,
          name: parsedName,
          barcode: null,
          foodGroup,
          defaultUnit: draftLine.unit,
          isPriority: false,
          minQuantityMilli: null,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
          syncStatus: 'PENDING_UPSERT',
          localRevision: 1,
          rejectedReason: null,
          everSynced: false,
        };
      }
      productsToSave.set(newProductId, product);
    }

    const lotQuantityMilli = convertQuantityToUnit(
      draftLine.quantityMilli,
      draftLine.unit,
      product.defaultUnit,
    );
    if (lotQuantityMilli === null) {
      throw invalid('receipts.validation.unitIncompatible');
    }

    const previous = existingLineById.get(draftLine.id);
    const lotId = previous?.lotId ?? context.newId();
    const movementId = previous?.movementId ?? context.newId();
    const newProductId = hasNew ? draftLine.newProductId : null;
    const matchedProductId = hasExisting ? draftLine.matchedProductId : null;

    const line: ReceiptLine = {
      id: draftLine.id,
      receiptId,
      lineNo: planned.length + 1,
      rawText: draftLine.rawText,
      parsedName,
      quantityMilli: draftLine.quantityMilli,
      unit: draftLine.unit,
      unitPriceCents: draftLine.unitPriceCents,
      totalPriceCents: draftLine.totalPriceCents,
      matchedProductId,
      newProductId,
      newProductCatalogFoodId: newProductId === null ? null : draftLine.newProductCatalogFoodId,
      newProductFoodGroup: newProductId === null ? null : draftLine.newProductFoodGroup,
      location: draftLine.location,
      printedExpiry: draftLine.printedExpiry,
      expiresOn: draftLine.expiresOn,
      expirySource: draftLine.expirySource,
      lotId,
      movementId,
      lotQuantityMilli,
      lotUnit: product.defaultUnit,
      createdAt: previous?.createdAt ?? now,
      updatedAt: now,
    };

    const item: InventoryItem = {
      id: lotId,
      householdId,
      productId: product.id,
      kind: 'INGREDIENT',
      quantityMilli: lotQuantityMilli,
      unit: product.defaultUnit,
      location: draftLine.location,
      state: 'SEALED',
      purchasedOn: purchasedAt,
      printedExpiry: draftLine.printedExpiry,
      locationSince: now,
      openedAt: null,
      thawedAt: null,
      expiresOn: draftLine.expiresOn,
      expirySource: draftLine.expirySource,
      recipeRef: null,
      portions: null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      syncStatus: 'PENDING_UPSERT',
      localRevision: 1,
      rejectedReason: null,
      everSynced: false,
    };

    const movement: InventoryMovement = {
      id: movementId,
      householdId,
      itemId: lotId,
      userId: null,
      type: 'ADD',
      quantityDeltaMilli: lotQuantityMilli,
      fromLocation: null,
      toLocation: draftLine.location,
      reason: null,
      createdAt: now,
      syncStatus: 'PENDING_UPSERT',
      rejectedReason: null,
    };

    planned.push({ line, item, movement });
  }

  for (const product of productsToSave.values()) {
    stores.inventory.saveProduct(product);
  }
  for (const entry of planned) {
    stores.inventory.saveItem(entry.item, entry.movement);
  }

  const lines = planned.map((entry) => entry.line);
  const receipt: Receipt = {
    ...existing,
    storeId,
    storeName,
    purchasedAt,
    totalCents: draft.totalCents,
    localStatus: 'CONFIRM_PENDING',
    serverStatus: existing.serverStatus ?? 'PENDING_REVIEW',
    parserKey: existing.parserKey,
    errorReason: null,
    localDirty: false,
    pendingConfirmation: true,
    updatedAt: now,
    confirmedAt: null,
  };
  stores.receipts.saveReceiptWithLines(receipt, lines);

  return {
    receipt,
    lines,
    products: [...productsToSave.values()],
    items: planned.map((entry) => entry.item),
    movements: planned.map((entry) => entry.movement),
  };
}
