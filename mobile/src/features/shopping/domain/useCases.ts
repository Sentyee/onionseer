import { calculateExpiry } from '@/src/features/inventory/domain/expiry/expiry';
import { isValidQuantityMilli } from '@/src/features/inventory/domain/quantity';
import {
  isUnit,
  type ExpiryCatalogLookup,
  type ExpirySource,
  type InventoryContext,
  type InventoryItem,
  type InventoryMovement,
  type Location,
  type Product,
} from '@/src/features/inventory/domain/types';
import { createProduct } from '@/src/features/inventory/domain/useCases';
import {
  isReasonableIsoDate,
  validateBarcode,
  validateProductName,
} from '@/src/features/inventory/domain/validation';
import { ShoppingError } from './errors';
import { recalculateAutoPriorityItems } from './recalculation';
import type {
  AppStore,
  BuyShoppingItemInput,
  BuyShoppingItemResult,
  DeleteShoppingItemResult,
  ManualShoppingItemInput,
  ShoppingItem,
} from './types';
import {
  validateShoppingLocation,
  validateShoppingName,
  validateShoppingQuantityMilli,
  validateShoppingUnit,
} from './validation';

function validationError(key: string): ShoppingError {
  return new ShoppingError('validation', key);
}

function trimToNull(value: string | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function todayFromNow(now: string): string {
  return now.slice(0, 10);
}

const EMPTY_EXPIRY_CATALOG: ExpiryCatalogLookup = {
  getFood: () => null,
  listRules: () => [],
};

function calculatedExpiry(
  context: InventoryContext,
  householdId: string,
  fields: {
    location: Location;
    catalogFoodId: string | null;
    foodGroup: Product['foodGroup'];
    purchasedOn: string | null;
    printedExpiry: string | null;
    createdAt: string;
  },
): { expiresOn: string | null; expirySource: ExpirySource | null } {
  const calculation = calculateExpiry(
    {
      kind: 'INGREDIENT',
      state: 'SEALED',
      location: fields.location,
      catalogFoodId: fields.catalogFoodId,
      foodGroup: fields.foodGroup,
      purchasedOn: fields.purchasedOn,
      printedExpiry: fields.printedExpiry,
      createdAt: fields.createdAt,
      locationSince: fields.createdAt,
      openedAt: null,
      thawedAt: null,
    },
    context.catalog ?? EMPTY_EXPIRY_CATALOG,
    context.timezoneFor?.(householdId) ?? 'UTC',
  );
  return calculation.status === 'calculated'
    ? { expiresOn: calculation.expiresOn, expirySource: calculation.expirySource }
    : { expiresOn: null, expirySource: null };
}

function manualExpiry(expiresOn: string | null): {
  expiresOn: string | null;
  expirySource: ExpirySource | null;
} {
  return expiresOn === null
    ? { expiresOn: null, expirySource: null }
    : { expiresOn, expirySource: 'USER' };
}

function validateOptionalDate(value: string | null | undefined, today: string): string | null {
  const normalized = trimToNull(value);
  if (normalized === null) {
    return null;
  }
  if (!isReasonableIsoDate(normalized, today)) {
    throw validationError('inventory.validation.dateInvalid');
  }
  return normalized;
}

/** Ítems pendientes (no comprados ni borrados), en el orden estable de la API. */
export function listPendingShoppingItems(store: AppStore, householdId: string): ShoppingItem[] {
  return store
    .listShoppingItems(householdId)
    .filter((item) => item.status === 'PENDING' && item.deletedAt === null)
    .sort((left, right) => {
      const byCreated = left.createdAt.localeCompare(right.createdAt);
      return byCreated !== 0 ? byCreated : left.id.localeCompare(right.id);
    });
}

function normalizeManualInput(
  store: AppStore,
  householdId: string,
  input: ManualShoppingItemInput,
): {
  productId: string | null;
  name: string;
  quantityMilli: number;
  unit: ManualShoppingItemInput['unit'];
} {
  const name = input.name.trim();
  const nameError = validateShoppingName(name);
  if (nameError) {
    throw validationError(nameError);
  }
  const quantityError = validateShoppingQuantityMilli(input.quantityMilli);
  if (quantityError) {
    throw validationError(quantityError);
  }
  if (!validateShoppingUnit(input.unit)) {
    throw validationError('inventory.validation.unitInvalid');
  }
  const productId = trimToNull(input.productId);
  if (productId !== null) {
    const product = store.getProduct(householdId, productId);
    if (!product || product.deletedAt !== null) {
      throw new ShoppingError('product_not_found');
    }
    if (input.unit !== product.defaultUnit) {
      throw validationError('shopping.validation.unitMismatch');
    }
  }
  return { productId, name, quantityMilli: input.quantityMilli, unit: input.unit };
}

function ensureNoDuplicatePending(
  store: AppStore,
  householdId: string,
  productId: string | null,
  exceptId: string | null,
): void {
  if (productId === null) {
    return;
  }
  const duplicate = store
    .listShoppingItems(householdId)
    .some(
      (candidate) =>
        candidate.householdId === householdId &&
        candidate.id !== exceptId &&
        candidate.productId === productId &&
        candidate.status === 'PENDING' &&
        candidate.deletedAt === null,
    );
  if (duplicate) {
    throw new ShoppingError('shopping_item_duplicate');
  }
}

/** Alta manual (PUT idempotente). Un id nuevo lo genera el contexto. */
export function createManualShoppingItem(
  store: AppStore,
  context: InventoryContext,
  householdId: string,
  input: ManualShoppingItemInput,
): ShoppingItem {
  return store.runInTransaction(householdId, (tx) => {
    const normalized = normalizeManualInput(tx, householdId, input);
    ensureNoDuplicatePending(tx, householdId, normalized.productId, null);
    const now = context.now();
    const item: ShoppingItem = {
      id: context.newId(),
      householdId,
      productId: normalized.productId,
      name: normalized.name,
      quantityMilli: normalized.quantityMilli,
      unit: normalized.unit,
      source: 'MANUAL',
      status: 'PENDING',
      addedBy: null,
      boughtBy: null,
      boughtAt: null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      syncStatus: 'PENDING_UPSERT',
      localRevision: 1,
      rejectedReason: null,
      everSynced: false,
    };
    tx.saveShoppingItem(item);
    return item;
  });
}

/**
 * Edición manual de un ítem existente. Cualquier edición lo deja MANUAL (si
 * era AUTO_PRIORITY, el recálculo ya no lo pisa). Un BOUGHT es inmutable.
 */
export function updateManualShoppingItem(
  store: AppStore,
  context: InventoryContext,
  householdId: string,
  itemId: string,
  input: ManualShoppingItemInput,
): ShoppingItem {
  return store.runInTransaction(householdId, (tx) => {
    const existing = tx.getShoppingItem(householdId, itemId);
    if (!existing || existing.deletedAt !== null) {
      throw new ShoppingError('shopping_item_not_found');
    }
    if (existing.status === 'BOUGHT') {
      throw new ShoppingError('shopping_item_immutable');
    }
    const normalized = normalizeManualInput(tx, householdId, input);
    ensureNoDuplicatePending(tx, householdId, normalized.productId, itemId);
    if (
      existing.source === 'MANUAL' &&
      existing.productId === normalized.productId &&
      existing.name === normalized.name &&
      existing.quantityMilli === normalized.quantityMilli &&
      existing.unit === normalized.unit
    ) {
      return existing;
    }
    const now = context.now();
    const updated: ShoppingItem = {
      ...existing,
      productId: normalized.productId,
      name: normalized.name,
      quantityMilli: normalized.quantityMilli,
      unit: normalized.unit,
      source: 'MANUAL',
      status: 'PENDING',
      boughtAt: null,
      boughtBy: null,
      updatedAt: now,
      syncStatus: 'PENDING_UPSERT',
      localRevision: existing.localRevision + 1,
      rejectedReason: null,
    };
    tx.saveShoppingItem(updated);
    return updated;
  });
}

/**
 * Borra un ítem pendiente. No recalcula: un automático borrado no se recrea en
 * el acto (sí en el siguiente cambio de inventario o con refresh).
 */
export function deleteShoppingItem(
  store: AppStore,
  context: InventoryContext,
  householdId: string,
  itemId: string,
): DeleteShoppingItemResult {
  return store.runInTransaction(householdId, (tx) => {
    const existing = tx.getShoppingItem(householdId, itemId);
    if (!existing || existing.deletedAt !== null) {
      throw new ShoppingError('shopping_item_not_found');
    }
    if (existing.status === 'BOUGHT') {
      throw new ShoppingError('shopping_item_immutable');
    }
    if (!existing.everSynced) {
      tx.deleteShoppingItemHard(householdId, itemId);
      return { mode: 'hard' };
    }
    const now = context.now();
    const deleted: ShoppingItem = {
      ...existing,
      deletedAt: now,
      updatedAt: now,
      syncStatus: 'PENDING_DELETE',
      localRevision: existing.localRevision + 1,
      rejectedReason: null,
    };
    tx.saveShoppingItem(deleted);
    return { mode: 'soft', item: deleted };
  });
}

function findActiveProduct(store: AppStore, householdId: string, productId: string): Product {
  const product = store.getProduct(householdId, productId);
  if (!product || product.deletedAt !== null) {
    throw new ShoppingError('product_not_found');
  }
  return product;
}

/**
 * Compra un ítem pendiente en una única transacción local: crea el producto si
 * hace falta, ingresa un lote INGREDIENTE SEALED con su movimiento ADD, marca
 * el ítem BOUGHT y recalcula los automáticos (si el stock sigue bajo el mínimo
 * aparece un nuevo AUTO_PRIORITY por el déficit restante).
 */
export function buyShoppingItem(
  store: AppStore,
  context: InventoryContext,
  householdId: string,
  itemId: string,
  input: BuyShoppingItemInput,
): BuyShoppingItemResult {
  return store.runInTransaction(householdId, (tx) => {
    const shoppingItem = tx.getShoppingItem(householdId, itemId);
    if (!shoppingItem || shoppingItem.deletedAt !== null) {
      throw new ShoppingError('shopping_item_not_found');
    }
    if (shoppingItem.status === 'BOUGHT') {
      throw new ShoppingError('shopping_item_immutable');
    }
    if (!validateShoppingLocation(input.location)) {
      throw validationError('inventory.validation.locationInvalid');
    }
    const location: Location = input.location;
    if (!isValidQuantityMilli(input.quantityMilli)) {
      throw validationError('shopping.validation.quantityInvalid');
    }
    const now = context.now();
    const today = todayFromNow(now);
    const purchasedOn = validateOptionalDate(input.purchasedOn, today);
    const printedExpiry = validateOptionalDate(input.printedExpiry, today);
    const expiresOnInput = validateOptionalDate(input.expiresOn, today);
    const expiryEdited = input.expiryEdited ?? expiresOnInput !== null;
    if (
      purchasedOn !== null &&
      expiryEdited &&
      expiresOnInput !== null &&
      expiresOnInput < purchasedOn
    ) {
      throw validationError('inventory.validation.expiresBeforePurchased');
    }

    const requestedExistingId = trimToNull(input.productId);
    const hasNewProduct = input.newProduct !== null && input.newProduct !== undefined;
    let product: Product;
    let createdProduct: Product | null = null;

    if (shoppingItem.productId !== null) {
      if (requestedExistingId !== null || hasNewProduct) {
        throw validationError('shopping.validation.productNotAllowed');
      }
      product = findActiveProduct(tx, householdId, shoppingItem.productId);
    } else if ((requestedExistingId === null) === !hasNewProduct) {
      // Ni exactamente uno de los dos: ambos o ninguno.
      throw validationError('shopping.validation.productRequired');
    } else if (requestedExistingId !== null) {
      product = findActiveProduct(tx, householdId, requestedExistingId);
    } else {
      const newProductInput = input.newProduct!;
      const nameError = validateProductName(newProductInput.name);
      if (nameError) {
        throw validationError(nameError);
      }
      const barcodeError = validateBarcode(newProductInput.barcode ?? '');
      if (barcodeError) {
        throw validationError(barcodeError);
      }
      if (!isUnit(newProductInput.defaultUnit)) {
        throw validationError('inventory.validation.unitInvalid');
      }
      // Fija el reloj para que el producto y el lote de la compra compartan instante.
      const fixedContext = { ...context, now: () => now };
      createdProduct = createProduct(tx, fixedContext, householdId, newProductInput);
      product = createdProduct;
    }

    const expiry = expiryEdited
      ? manualExpiry(expiresOnInput)
      : calculatedExpiry(context, householdId, {
          location,
          catalogFoodId: product.catalogFoodId,
          foodGroup: product.foodGroup,
          purchasedOn,
          printedExpiry,
          createdAt: now,
        });

    const item: InventoryItem = {
      id: context.newId(),
      householdId,
      productId: product.id,
      kind: 'INGREDIENT',
      quantityMilli: input.quantityMilli,
      unit: product.defaultUnit,
      location,
      state: 'SEALED',
      purchasedOn,
      printedExpiry,
      locationSince: now,
      openedAt: null,
      thawedAt: null,
      expiresOn: expiry.expiresOn,
      expirySource: expiry.expirySource,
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
      id: context.newId(),
      householdId,
      itemId: item.id,
      userId: null,
      type: 'ADD',
      quantityDeltaMilli: input.quantityMilli,
      fromLocation: null,
      toLocation: location,
      reason: null,
      createdAt: now,
      syncStatus: 'PENDING_UPSERT',
      rejectedReason: null,
    };
    const bought: ShoppingItem = {
      ...shoppingItem,
      productId: product.id,
      unit: product.defaultUnit,
      status: 'BOUGHT',
      boughtBy: null,
      boughtAt: now,
      updatedAt: now,
      syncStatus: 'PENDING_UPSERT',
      localRevision: shoppingItem.localRevision + 1,
      rejectedReason: null,
    };

    tx.saveItem(item, movement);
    tx.saveShoppingItem(bought);
    recalculateAutoPriorityItems(tx, context, householdId, now);
    return {
      shoppingItem: bought,
      item,
      movement,
      product,
      createdProduct,
    };
  });
}

/** Fuerza el recálculo de todos los automáticos del hogar (idempotente sin cambios). */
export function refreshShoppingList(
  store: AppStore,
  context: InventoryContext,
  householdId: string,
): void {
  store.runInTransaction(householdId, (tx) => {
    recalculateAutoPriorityItems(tx, context, householdId, context.now());
  });
}
