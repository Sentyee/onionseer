import { InventoryError } from './errors';
import { MAX_QUANTITY_MILLI, isValidQuantityMilli } from './quantity';
import {
  isItemKind,
  isItemState,
  isLocation,
  isUnit,
  type DeleteItemResult,
  type DeleteProductResult,
  type InventoryContext,
  type InventoryItem,
  type InventoryMovement,
  type InventoryStore,
  type ItemDetailsInput,
  type ItemMutationResult,
  type Location,
  type MovementType,
  type Product,
  type ProductInput,
} from './types';
import { isReasonableIsoDate, validateBarcode, validateProductName } from './validation';

function validationError(key: string): InventoryError {
  return new InventoryError('validation', key);
}

function trimToNull(value: string | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function normalizeProductFields(
  input: ProductInput,
  existing?: Product,
): Pick<Product, 'name' | 'barcode' | 'defaultUnit' | 'isPriority' | 'minQuantityMilli'> {
  const name = input.name.trim();
  const nameError = validateProductName(name);
  if (nameError) {
    throw validationError(nameError);
  }
  const barcode = trimToNull(input.barcode);
  if (barcode !== null) {
    const barcodeError = validateBarcode(barcode);
    if (barcodeError) {
      throw validationError(barcodeError);
    }
  }
  if (!isUnit(input.defaultUnit)) {
    throw validationError('inventory.validation.unitInvalid');
  }

  const isPriority = input.isPriority ?? existing?.isPriority ?? false;
  const minQuantityMilli =
    input.minQuantityMilli !== undefined
      ? input.minQuantityMilli
      : (existing?.minQuantityMilli ?? null);

  if (isPriority && minQuantityMilli === null) {
    throw validationError('inventory.validation.minQuantityRequired');
  }
  if (
    minQuantityMilli !== null &&
    (!isValidQuantityMilli(minQuantityMilli) || minQuantityMilli > MAX_QUANTITY_MILLI)
  ) {
    throw validationError('inventory.validation.minQuantityInvalid');
  }

  return { name, barcode, defaultUnit: input.defaultUnit, isPriority, minQuantityMilli };
}

function buildNewProduct(
  context: InventoryContext,
  householdId: string,
  input: ProductInput,
  now: string,
): Product {
  const fields = normalizeProductFields(input);
  return {
    id: context.newId(),
    householdId,
    catalogFoodId: null,
    ...fields,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    syncStatus: 'PENDING_UPSERT',
    localRevision: 1,
    rejectedReason: null,
    everSynced: false,
  };
}

interface NormalizedItemDetails {
  kind: ItemDetailsInput['kind'];
  quantityMilli: number;
  unit: ItemDetailsInput['unit'];
  state: ItemDetailsInput['state'];
  purchasedOn: string | null;
  printedExpiry: string | null;
  expiresOn: string | null;
  recipeRef: string | null;
  portions: number | null;
}

function validateDateValue(value: string | null, today: string): string | null {
  const normalized = trimToNull(value);
  if (normalized === null) {
    return null;
  }
  if (!isReasonableIsoDate(normalized, today)) {
    throw validationError('inventory.validation.dateInvalid');
  }
  return normalized;
}

function normalizeItemDetails(input: ItemDetailsInput, today: string): NormalizedItemDetails {
  if (!isItemKind(input.kind)) {
    throw validationError('inventory.validation.kindInvalid');
  }
  if (!isUnit(input.unit)) {
    throw validationError('inventory.validation.unitInvalid');
  }
  if (!isItemState(input.state)) {
    throw validationError('inventory.validation.stateInvalid');
  }
  if (!isValidQuantityMilli(input.quantityMilli)) {
    throw validationError('inventory.validation.quantityInvalid');
  }

  const purchasedOn = validateDateValue(input.purchasedOn, today);
  const printedExpiry = validateDateValue(input.printedExpiry, today);
  const expiresOn = validateDateValue(input.expiresOn, today);
  if (purchasedOn !== null && expiresOn !== null && expiresOn < purchasedOn) {
    throw validationError('inventory.validation.expiresBeforePurchased');
  }

  const recipeRef = trimToNull(input.recipeRef);
  const portions = input.portions;

  if (input.kind === 'INGREDIENT') {
    if (recipeRef !== null) {
      throw validationError('inventory.validation.recipeRefNotAllowed');
    }
    if (portions !== null && portions !== undefined) {
      throw validationError('inventory.validation.portionsNotAllowed');
    }
    const hasExisting = trimToNull(input.productId) !== null;
    const hasNew = input.newProduct !== null && input.newProduct !== undefined;
    if (hasExisting && hasNew) {
      throw validationError('inventory.validation.productNotAllowed');
    }
    if (!hasExisting && !hasNew) {
      throw validationError('inventory.validation.productRequired');
    }
  } else {
    if (
      trimToNull(input.productId) !== null ||
      (input.newProduct !== null && input.newProduct !== undefined)
    ) {
      throw validationError('inventory.validation.productNotAllowed');
    }
    if (recipeRef !== null && recipeRef.length > 255) {
      throw validationError('inventory.validation.recipeRefLength');
    }
    if (portions !== null && portions !== undefined) {
      if (!Number.isSafeInteger(portions) || portions < 1 || portions > 2_147_483_647) {
        throw validationError('inventory.validation.portionsInvalid');
      }
    }
  }

  return {
    kind: input.kind,
    quantityMilli: input.quantityMilli,
    unit: input.unit,
    state: input.state,
    purchasedOn,
    printedExpiry,
    expiresOn,
    recipeRef: input.kind === 'PREPARED_DISH' ? recipeRef : null,
    portions:
      input.kind === 'PREPARED_DISH' && portions !== null && portions !== undefined
        ? portions
        : null,
  };
}

interface ProductSelection {
  product: Product | null;
  /** Producto nuevo que hay que insertar en la misma transacción que el lote. */
  created: Product | null;
}

function resolveItemProduct(
  store: InventoryStore,
  context: InventoryContext,
  householdId: string,
  input: ItemDetailsInput,
  details: NormalizedItemDetails,
  now: string,
): ProductSelection {
  if (details.kind === 'PREPARED_DISH') {
    return { product: null, created: null };
  }
  const existingId = trimToNull(input.productId);
  if (existingId !== null) {
    const existing = store.getProduct(householdId, existingId);
    if (!existing || existing.deletedAt !== null) {
      throw new InventoryError('product_not_found');
    }
    return { product: existing, created: null };
  }
  if (input.newProduct) {
    // La creación rápida usa la unidad elegida para el lote como unidad por defecto.
    const created = buildNewProduct(
      context,
      householdId,
      { ...input.newProduct, defaultUnit: details.unit },
      now,
    );
    return { product: created, created };
  }
  throw validationError('inventory.validation.productRequired');
}

function buildMovement(
  context: InventoryContext,
  params: {
    householdId: string;
    itemId: string;
    type: MovementType;
    quantityDeltaMilli: number | null;
    fromLocation: Location | null;
    toLocation: Location | null;
    reason: string | null;
    now: string;
  },
): InventoryMovement {
  return {
    id: context.newId(),
    householdId: params.householdId,
    itemId: params.itemId,
    userId: null,
    type: params.type,
    quantityDeltaMilli: params.quantityDeltaMilli,
    fromLocation: params.fromLocation,
    toLocation: params.toLocation,
    reason: params.reason,
    createdAt: params.now,
    syncStatus: 'PENDING_UPSERT',
    rejectedReason: null,
  };
}

function todayFromNow(now: string): string {
  return now.slice(0, 10);
}

export function createProduct(
  store: InventoryStore,
  context: InventoryContext,
  householdId: string,
  input: ProductInput,
): Product {
  const now = context.now();
  const product = buildNewProduct(context, householdId, input, now);
  store.saveProduct(product);
  return product;
}

export function updateProduct(
  store: InventoryStore,
  context: InventoryContext,
  householdId: string,
  productId: string,
  input: ProductInput,
): Product {
  const existing = store.getProduct(householdId, productId);
  if (!existing || existing.deletedAt !== null) {
    throw new InventoryError('product_not_found');
  }
  const now = context.now();
  const fields = normalizeProductFields(input, existing);
  const updated: Product = {
    ...existing,
    ...fields,
    updatedAt: now,
    syncStatus: 'PENDING_UPSERT',
    localRevision: existing.localRevision + 1,
    rejectedReason: null,
  };
  store.saveProduct(updated);
  return updated;
}

export function deleteProduct(
  store: InventoryStore,
  context: InventoryContext,
  householdId: string,
  productId: string,
): DeleteProductResult {
  const existing = store.getProduct(householdId, productId);
  if (!existing || existing.deletedAt !== null) {
    throw new InventoryError('product_not_found');
  }
  if (store.countActiveItems(householdId, productId) > 0) {
    throw new InventoryError('product_has_active_items');
  }

  // Solo se borra físicamente si el servidor nunca ha conocido la fila. Una
  // fila ya sincronizada y editada (PENDING_UPSERT) debe enviar DELETE o el
  // pull posterior la resucitaría.
  if (!existing.everSynced) {
    store.deleteProductHard(householdId, productId);
    return { mode: 'hard' };
  }

  const now = context.now();
  const deleted: Product = {
    ...existing,
    deletedAt: now,
    updatedAt: now,
    syncStatus: 'PENDING_DELETE',
    localRevision: existing.localRevision + 1,
    rejectedReason: null,
  };
  store.saveProduct(deleted);
  return { mode: 'soft', product: deleted };
}

export function createItem(
  store: InventoryStore,
  context: InventoryContext,
  householdId: string,
  location: Location,
  input: ItemDetailsInput,
): ItemMutationResult {
  if (!isLocation(location)) {
    throw validationError('inventory.validation.locationInvalid');
  }
  const now = context.now();
  const details = normalizeItemDetails(input, todayFromNow(now));
  const selection = resolveItemProduct(store, context, householdId, input, details, now);

  const item: InventoryItem = {
    id: context.newId(),
    householdId,
    productId: selection.product?.id ?? null,
    kind: details.kind,
    quantityMilli: details.quantityMilli,
    unit: details.unit,
    location,
    state: details.state,
    purchasedOn: details.purchasedOn,
    printedExpiry: details.printedExpiry,
    locationSince: now,
    expiresOn: details.expiresOn,
    expirySource: details.expiresOn === null ? null : 'USER',
    recipeRef: details.recipeRef,
    portions: details.portions,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    syncStatus: 'PENDING_UPSERT',
    localRevision: 1,
    rejectedReason: null,
    everSynced: false,
  };
  const movement = buildMovement(context, {
    householdId,
    itemId: item.id,
    type: 'ADD',
    quantityDeltaMilli: details.quantityMilli,
    fromLocation: null,
    toLocation: location,
    reason: null,
    now,
  });

  if (selection.created) {
    store.saveProductAndItem(selection.created, item, movement);
  } else {
    store.saveItem(item, movement);
  }
  return { item, movement, product: selection.product };
}

export function updateItem(
  store: InventoryStore,
  context: InventoryContext,
  householdId: string,
  itemId: string,
  input: ItemDetailsInput,
): ItemMutationResult {
  const existing = store.getItem(householdId, itemId);
  if (!existing || existing.deletedAt !== null) {
    throw new InventoryError('item_not_found');
  }
  const now = context.now();
  const details = normalizeItemDetails(input, todayFromNow(now));
  const selection = resolveItemProduct(store, context, householdId, input, details, now);

  const item: InventoryItem = {
    ...existing,
    productId: selection.product?.id ?? null,
    kind: details.kind,
    quantityMilli: details.quantityMilli,
    unit: details.unit,
    state: details.state,
    purchasedOn: details.purchasedOn,
    printedExpiry: details.printedExpiry,
    expiresOn: details.expiresOn,
    expirySource: details.expiresOn === null ? null : 'USER',
    recipeRef: details.recipeRef,
    portions: details.portions,
    updatedAt: now,
    syncStatus: 'PENDING_UPSERT',
    localRevision: existing.localRevision + 1,
    rejectedReason: null,
    // La edición no cambia la ubicación ni su fecha: para eso está moveItem.
    location: existing.location,
    locationSince: existing.locationSince,
  };
  const movement = buildMovement(context, {
    householdId,
    itemId: item.id,
    type: 'ADJUST',
    quantityDeltaMilli: details.quantityMilli - existing.quantityMilli,
    fromLocation: null,
    toLocation: null,
    reason: null,
    now,
  });

  if (selection.created) {
    store.saveProductAndItem(selection.created, item, movement);
  } else {
    store.saveItem(item, movement);
  }
  return { item, movement, product: selection.product };
}

export function moveItem(
  store: InventoryStore,
  context: InventoryContext,
  householdId: string,
  itemId: string,
  toLocation: Location,
): ItemMutationResult {
  if (!isLocation(toLocation)) {
    throw validationError('inventory.validation.locationInvalid');
  }
  const existing = store.getItem(householdId, itemId);
  if (!existing || existing.deletedAt !== null) {
    throw new InventoryError('item_not_found');
  }
  if (existing.location === toLocation) {
    throw new InventoryError('same_location');
  }
  const now = context.now();
  // La caducidad no se recalcula en 2c: las reglas de vida útil son de la Fase 3.
  const item: InventoryItem = {
    ...existing,
    location: toLocation,
    locationSince: now,
    updatedAt: now,
    syncStatus: 'PENDING_UPSERT',
    localRevision: existing.localRevision + 1,
    rejectedReason: null,
  };
  const movement = buildMovement(context, {
    householdId,
    itemId: item.id,
    type: 'MOVE',
    quantityDeltaMilli: null,
    fromLocation: existing.location,
    toLocation,
    reason: null,
    now,
  });
  store.saveItem(item, movement);
  return { item, movement, product: null };
}

export function deleteItem(
  store: InventoryStore,
  context: InventoryContext,
  householdId: string,
  itemId: string,
): DeleteItemResult {
  const existing = store.getItem(householdId, itemId);
  if (!existing || existing.deletedAt !== null) {
    throw new InventoryError('item_not_found');
  }

  if (!existing.everSynced) {
    // Nunca llegó al servidor: se borra físicamente (y con él sus movimientos pendientes).
    store.deleteItemHard(householdId, itemId);
    return { mode: 'hard' };
  }

  const now = context.now();
  const deleted: InventoryItem = {
    ...existing,
    deletedAt: now,
    updatedAt: now,
    syncStatus: 'PENDING_DELETE',
    localRevision: existing.localRevision + 1,
    rejectedReason: null,
  };
  store.saveItem(deleted, null);
  return { mode: 'soft', item: deleted };
}
