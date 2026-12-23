import type { FoodGroup } from '@/src/features/catalog/domain/catalog';
import { isFoodGroup } from '@/src/features/catalog/domain/catalog';
import { InventoryError } from './errors';
import { calculateExpiry } from './expiry/expiry';
import { MAX_QUANTITY_MILLI, isValidQuantityMilli } from './quantity';
import {
  isItemKind,
  isItemState,
  isLocation,
  isUnit,
  type DeleteItemResult,
  type DeleteProductResult,
  type ExpiryCatalogLookup,
  type ExpirySource,
  type InventoryContext,
  type InventoryItem,
  type InventoryMovement,
  type ItemDetailsInput,
  type ItemKind,
  type ItemMutationResult,
  type ItemState,
  type Location,
  type MovementType,
  type Product,
  type ProductInput,
  type QuantityActionResult,
} from './types';
import { isReasonableIsoDate, validateBarcode, validateProductName } from './validation';
import type { AppStore } from '@/src/features/shopping/domain/types';
import { recalculateAutoPriorityItems } from '@/src/features/shopping/domain/recalculation';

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

function normalizeFoodGroup(value: unknown): FoodGroup | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'string' && value.trim().length === 0) {
    return null;
  }
  if (!isFoodGroup(value)) {
    throw validationError('inventory.validation.foodGroupInvalid');
  }
  return value;
}

function normalizeProductFields(
  input: ProductInput,
  existing?: Product,
  catalog?: ExpiryCatalogLookup,
): Pick<
  Product,
  | 'name'
  | 'barcode'
  | 'defaultUnit'
  | 'catalogFoodId'
  | 'foodGroup'
  | 'isPriority'
  | 'minQuantityMilli'
> {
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
  const catalogFoodId =
    input.catalogFoodId !== undefined
      ? trimToNull(input.catalogFoodId)
      : (existing?.catalogFoodId ?? null);

  const explicitFoodGroup =
    input.foodGroup !== undefined ? normalizeFoodGroup(input.foodGroup) : undefined;
  let foodGroup: FoodGroup | null;
  if (catalogFoodId !== null) {
    const derived = catalog?.getFood(catalogFoodId)?.foodGroup ?? null;
    if (derived !== null) {
      if (
        explicitFoodGroup !== undefined &&
        explicitFoodGroup !== null &&
        explicitFoodGroup !== derived
      ) {
        throw validationError('inventory.validation.foodGroupMismatch');
      }
      foodGroup = derived;
    } else if (explicitFoodGroup !== undefined) {
      foodGroup = explicitFoodGroup;
    } else {
      foodGroup = existing?.foodGroup ?? null;
    }
  } else {
    foodGroup = explicitFoodGroup !== undefined ? explicitFoodGroup : (existing?.foodGroup ?? null);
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

  return {
    name,
    barcode,
    defaultUnit: input.defaultUnit,
    catalogFoodId,
    foodGroup,
    isPriority,
    minQuantityMilli,
  };
}

function buildNewProduct(
  context: InventoryContext,
  householdId: string,
  input: ProductInput,
  now: string,
): Product {
  const fields = normalizeProductFields(input, undefined, context.catalog);
  return {
    id: context.newId(),
    householdId,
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
  store: AppStore,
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

const EMPTY_EXPIRY_CATALOG: ExpiryCatalogLookup = {
  getFood: () => null,
  listRules: () => [],
};

interface AutoExpiryFields {
  kind: ItemKind;
  state: ItemState;
  location: Location;
  catalogFoodId: string | null;
  foodGroup: FoodGroup | null;
  purchasedOn: string | null;
  printedExpiry: string | null;
  createdAt: string;
  locationSince: string;
  openedAt: string | null;
  thawedAt: string | null;
}

function calculatedExpiry(
  context: InventoryContext,
  householdId: string,
  fields: AutoExpiryFields,
): { expiresOn: string | null; expirySource: ExpirySource | null } {
  const calculation = calculateExpiry(
    fields,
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

function resolveProductExpiryScope(
  store: AppStore,
  householdId: string,
  kind: ItemKind,
  productId: string | null,
): { catalogFoodId: string | null; foodGroup: FoodGroup | null } {
  if (kind !== 'INGREDIENT' || productId === null) {
    return { catalogFoodId: null, foodGroup: null };
  }
  const product = store.getProduct(householdId, productId);
  return {
    catalogFoodId: product?.catalogFoodId ?? null,
    foodGroup: product?.foodGroup ?? null,
  };
}

export function createProduct(
  store: AppStore,
  context: InventoryContext,
  householdId: string,
  input: ProductInput,
): Product {
  return store.runInTransaction(householdId, (tx) => {
    const now = context.now();
    const product = buildNewProduct(context, householdId, input, now);
    tx.saveProduct(product);
    recalculateAutoPriorityItems(tx, context, householdId, now);
    return product;
  });
}

export function updateProduct(
  store: AppStore,
  context: InventoryContext,
  householdId: string,
  productId: string,
  input: ProductInput,
): Product {
  return store.runInTransaction(householdId, (tx) => {
    const existing = tx.getProduct(householdId, productId);
    if (!existing || existing.deletedAt !== null) {
      throw new InventoryError('product_not_found');
    }
    const now = context.now();
    const fields = normalizeProductFields(input, existing, context.catalog);
    const updated: Product = {
      ...existing,
      ...fields,
      updatedAt: now,
      syncStatus: 'PENDING_UPSERT',
      localRevision: existing.localRevision + 1,
      rejectedReason: null,
    };
    tx.saveProduct(updated);
    recalculateAutoPriorityItems(tx, context, householdId, now);
    return updated;
  });
}

export function deleteProduct(
  store: AppStore,
  context: InventoryContext,
  householdId: string,
  productId: string,
): DeleteProductResult {
  return store.runInTransaction(householdId, (tx) => {
    const existing = tx.getProduct(householdId, productId);
    if (!existing || existing.deletedAt !== null) {
      throw new InventoryError('product_not_found');
    }
    if (tx.countActiveItems(householdId, productId) > 0) {
      throw new InventoryError('product_has_active_items');
    }

    // Solo se borra físicamente si el servidor nunca ha conocido la fila. Una
    // fila ya sincronizada y editada (PENDING_UPSERT) debe enviar DELETE o el
    // pull posterior la resucitaría.
    if (!existing.everSynced) {
      const now = context.now();
      tx.deleteProductHard(householdId, productId);
      // Los manuales pendientes que apuntaban a un producto que nunca llegó al
      // servidor se conservan como snapshot sin vínculo (si no, el push los
      // rechazaría por producto inexistente).
      for (const item of tx.listShoppingItems(householdId)) {
        if (
          item.productId === productId &&
          item.status === 'PENDING' &&
          item.deletedAt === null &&
          item.source !== 'AUTO_PRIORITY'
        ) {
          tx.saveShoppingItem({
            ...item,
            productId: null,
            updatedAt: now,
            syncStatus: 'PENDING_UPSERT',
            localRevision: item.localRevision + 1,
            rejectedReason: null,
          });
        }
      }
      recalculateAutoPriorityItems(tx, context, householdId, now);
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
    tx.saveProduct(deleted);
    recalculateAutoPriorityItems(tx, context, householdId, now);
    return { mode: 'soft', product: deleted };
  });
}

export function createItem(
  store: AppStore,
  context: InventoryContext,
  householdId: string,
  location: Location,
  input: ItemDetailsInput,
): ItemMutationResult {
  return store.runInTransaction(householdId, (tx) => {
    if (!isLocation(location)) {
      throw validationError('inventory.validation.locationInvalid');
    }
    const now = context.now();
    const details = normalizeItemDetails(input, todayFromNow(now));
    const selection = resolveItemProduct(tx, context, householdId, input, details, now);
    const openedAt = details.state === 'OPENED' ? now : null;
    const thawedAt = details.state === 'THAWED' ? now : null;
    const expiryEdited = input.expiryEdited ?? details.expiresOn !== null;
    const expiry = expiryEdited
      ? manualExpiry(details.expiresOn)
      : calculatedExpiry(context, householdId, {
          kind: details.kind,
          state: details.state,
          location,
          catalogFoodId: selection.product?.catalogFoodId ?? null,
          foodGroup: selection.product?.foodGroup ?? null,
          purchasedOn: details.purchasedOn,
          printedExpiry: details.printedExpiry,
          createdAt: now,
          locationSince: now,
          openedAt,
          thawedAt,
        });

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
      openedAt,
      thawedAt,
      expiresOn: expiry.expiresOn,
      expirySource: expiry.expirySource,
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
      tx.saveProductAndItem(selection.created, item, movement);
    } else {
      tx.saveItem(item, movement);
    }
    recalculateAutoPriorityItems(tx, context, householdId, now);
    return { item, movement, product: selection.product };
  });
}

export function updateItem(
  store: AppStore,
  context: InventoryContext,
  householdId: string,
  itemId: string,
  input: ItemDetailsInput,
): ItemMutationResult {
  return store.runInTransaction(householdId, (tx) => {
    const existing = tx.getItem(householdId, itemId);
    if (!existing || existing.deletedAt !== null) {
      throw new InventoryError('item_not_found');
    }
    const now = context.now();
    const details = normalizeItemDetails(input, todayFromNow(now));
    const selection = resolveItemProduct(tx, context, householdId, input, details, now);
    const openedAt =
      details.state === 'OPENED' && existing.state !== 'OPENED' && existing.openedAt === null
        ? now
        : existing.openedAt;
    const thawedAt =
      details.state === 'THAWED' && existing.state !== 'THAWED' && existing.thawedAt === null
        ? now
        : existing.thawedAt;
    const expiryEdited = input.expiryEdited ?? details.expiresOn !== null;
    const expiry = expiryEdited
      ? manualExpiry(details.expiresOn)
      : existing.expirySource === 'USER'
        ? { expiresOn: existing.expiresOn, expirySource: existing.expirySource }
        : calculatedExpiry(context, householdId, {
            kind: details.kind,
            state: details.state,
            // La edición no cambia la ubicación ni su fecha: para eso está moveItem.
            location: existing.location,
            catalogFoodId: selection.product?.catalogFoodId ?? null,
            foodGroup: selection.product?.foodGroup ?? null,
            purchasedOn: details.purchasedOn,
            printedExpiry: details.printedExpiry,
            createdAt: existing.createdAt,
            locationSince: existing.locationSince,
            openedAt,
            thawedAt,
          });

    const item: InventoryItem = {
      ...existing,
      productId: selection.product?.id ?? null,
      kind: details.kind,
      quantityMilli: details.quantityMilli,
      unit: details.unit,
      state: details.state,
      purchasedOn: details.purchasedOn,
      printedExpiry: details.printedExpiry,
      openedAt,
      thawedAt,
      expiresOn: expiry.expiresOn,
      expirySource: expiry.expirySource,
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
      tx.saveProductAndItem(selection.created, item, movement);
    } else {
      tx.saveItem(item, movement);
    }
    recalculateAutoPriorityItems(tx, context, householdId, now);
    return { item, movement, product: selection.product };
  });
}

export function moveItem(
  store: AppStore,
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
  const expiryScope = resolveProductExpiryScope(
    store,
    householdId,
    existing.kind,
    existing.productId,
  );
  const expiry =
    existing.state === 'THAWED'
      ? { expiresOn: existing.expiresOn, expirySource: existing.expirySource }
      : calculatedExpiry(context, householdId, {
          kind: existing.kind,
          state: existing.state,
          location: toLocation,
          catalogFoodId: expiryScope.catalogFoodId,
          foodGroup: expiryScope.foodGroup,
          purchasedOn: existing.purchasedOn,
          printedExpiry: existing.printedExpiry,
          createdAt: existing.createdAt,
          locationSince: now,
          openedAt: existing.openedAt,
          thawedAt: existing.thawedAt,
        });
  const item: InventoryItem = {
    ...existing,
    location: toLocation,
    locationSince: now,
    expiresOn: expiry.expiresOn,
    expirySource: expiry.expirySource,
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

/**
 * Abrir un lote: solo desde SEALED. Fija `opened_at = ahora` y recalcula la
 * caducidad con la regla de abierto (o la impresa si gana). La ubicación no
 * cambia. La UI solo ofrece abrir en Despensa/Nevera; el dominio es determinista
 * también en congelador por si llega un estado así desde la sincronización.
 */
export function openItem(
  store: AppStore,
  context: InventoryContext,
  householdId: string,
  itemId: string,
): ItemMutationResult {
  const existing = store.getItem(householdId, itemId);
  if (!existing || existing.deletedAt !== null) {
    throw new InventoryError('item_not_found');
  }
  if (existing.state !== 'SEALED') {
    throw new InventoryError('invalid_state_transition', 'inventory.errors.invalidStateTransition');
  }
  const now = context.now();
  const expiryScope = resolveProductExpiryScope(
    store,
    householdId,
    existing.kind,
    existing.productId,
  );
  const expiry = calculatedExpiry(context, householdId, {
    kind: existing.kind,
    state: 'OPENED',
    location: existing.location,
    catalogFoodId: expiryScope.catalogFoodId,
    foodGroup: expiryScope.foodGroup,
    purchasedOn: existing.purchasedOn,
    printedExpiry: existing.printedExpiry,
    createdAt: existing.createdAt,
    locationSince: existing.locationSince,
    openedAt: now,
    thawedAt: existing.thawedAt,
  });
  const item: InventoryItem = {
    ...existing,
    state: 'OPENED',
    openedAt: now,
    expiresOn: expiry.expiresOn,
    expirySource: expiry.expirySource,
    updatedAt: now,
    syncStatus: 'PENDING_UPSERT',
    localRevision: existing.localRevision + 1,
    rejectedReason: null,
  };
  const movement = buildMovement(context, {
    householdId,
    itemId: item.id,
    type: 'OPEN',
    quantityDeltaMilli: null,
    fromLocation: null,
    toLocation: null,
    reason: null,
    now,
  });
  store.saveItem(item, movement);
  return { item, movement, product: null };
}

/**
 * Descongelar un lote: solo desde el congelador y si no está ya THAWED. Fija
 * `thawed_at = ahora`, conserva la ubicación y aplica la regla de descongelado.
 */
export function thawItem(
  store: AppStore,
  context: InventoryContext,
  householdId: string,
  itemId: string,
): ItemMutationResult {
  const existing = store.getItem(householdId, itemId);
  if (!existing || existing.deletedAt !== null) {
    throw new InventoryError('item_not_found');
  }
  if (existing.location !== 'FREEZER' || existing.state === 'THAWED') {
    throw new InventoryError('invalid_state_transition', 'inventory.errors.invalidStateTransition');
  }
  const now = context.now();
  const expiryScope = resolveProductExpiryScope(
    store,
    householdId,
    existing.kind,
    existing.productId,
  );
  const expiry = calculatedExpiry(context, householdId, {
    kind: existing.kind,
    state: 'THAWED',
    location: existing.location,
    catalogFoodId: expiryScope.catalogFoodId,
    foodGroup: expiryScope.foodGroup,
    purchasedOn: existing.purchasedOn,
    printedExpiry: existing.printedExpiry,
    createdAt: existing.createdAt,
    locationSince: existing.locationSince,
    openedAt: existing.openedAt,
    thawedAt: now,
  });
  const item: InventoryItem = {
    ...existing,
    state: 'THAWED',
    thawedAt: now,
    expiresOn: expiry.expiresOn,
    expirySource: expiry.expirySource,
    updatedAt: now,
    syncStatus: 'PENDING_UPSERT',
    localRevision: existing.localRevision + 1,
    rejectedReason: null,
  };
  const movement = buildMovement(context, {
    householdId,
    itemId: item.id,
    type: 'THAW',
    quantityDeltaMilli: null,
    fromLocation: null,
    toLocation: null,
    reason: null,
    now,
  });
  store.saveItem(item, movement);
  return { item, movement, product: null };
}

export function consumeItem(
  store: AppStore,
  context: InventoryContext,
  householdId: string,
  itemId: string,
  quantityMilli: number,
): QuantityActionResult {
  return reduceItemQuantity(store, context, householdId, itemId, quantityMilli, 'CONSUME', null);
}

export function discardItem(
  store: AppStore,
  context: InventoryContext,
  householdId: string,
  itemId: string,
  quantityMilli: number,
  reason: string,
): QuantityActionResult {
  const cleanReason = trimToNull(reason);
  if (cleanReason === null) {
    throw validationError('inventory.validation.discardReasonRequired');
  }
  if (cleanReason.length > 255) {
    throw validationError('inventory.validation.discardReasonLength');
  }
  return reduceItemQuantity(
    store,
    context,
    householdId,
    itemId,
    quantityMilli,
    'DISCARD',
    cleanReason,
  );
}

function reduceItemQuantity(
  store: AppStore,
  context: InventoryContext,
  householdId: string,
  itemId: string,
  quantityMilli: number,
  type: 'CONSUME' | 'DISCARD',
  reason: string | null,
): QuantityActionResult {
  return store.runInTransaction(householdId, (tx) => {
    const existing = tx.getItem(householdId, itemId);
    if (!existing || existing.deletedAt !== null) {
      throw new InventoryError('item_not_found');
    }
    if (!isValidQuantityMilli(quantityMilli)) {
      throw validationError('inventory.validation.quantityInvalid');
    }
    if (quantityMilli > existing.quantityMilli) {
      throw new InventoryError('insufficient_quantity');
    }
    const now = context.now();
    const remaining = existing.quantityMilli - quantityMilli;

    if (remaining === 0 && !existing.everSynced) {
      // Nunca llegó al servidor: se borra físicamente igual que deleteItem, y el
      // movimiento tampoco se guarda porque no habría lote al que referenciarlo.
      tx.deleteItemHard(householdId, itemId);
      recalculateAutoPriorityItems(tx, context, householdId, now);
      return { mode: 'hard_deleted' as const, item: null, movement: null };
    }

    const movement = buildMovement(context, {
      householdId,
      itemId: itemId,
      type,
      quantityDeltaMilli: -quantityMilli,
      fromLocation: null,
      toLocation: null,
      reason,
      now,
    });

    if (remaining > 0) {
      const item: InventoryItem = {
        ...existing,
        quantityMilli: remaining,
        updatedAt: now,
        syncStatus: 'PENDING_UPSERT',
        localRevision: existing.localRevision + 1,
        rejectedReason: null,
      };
      tx.saveItem(item, movement);
      recalculateAutoPriorityItems(tx, context, householdId, now);
      return { mode: 'updated' as const, item, movement };
    }

    const item: InventoryItem = {
      ...existing,
      quantityMilli: 0,
      deletedAt: now,
      updatedAt: now,
      syncStatus: 'PENDING_DELETE',
      localRevision: existing.localRevision + 1,
      rejectedReason: null,
    };
    tx.saveItem(item, movement);
    recalculateAutoPriorityItems(tx, context, householdId, now);
    return { mode: 'soft_deleted' as const, item, movement };
  });
}

export function deleteItem(
  store: AppStore,
  context: InventoryContext,
  householdId: string,
  itemId: string,
): DeleteItemResult {
  return store.runInTransaction(householdId, (tx) => {
    const existing = tx.getItem(householdId, itemId);
    if (!existing || existing.deletedAt !== null) {
      throw new InventoryError('item_not_found');
    }
    const now = context.now();

    if (!existing.everSynced) {
      // Nunca llegó al servidor: se borra físicamente (y con él sus movimientos pendientes).
      tx.deleteItemHard(householdId, itemId);
      recalculateAutoPriorityItems(tx, context, householdId, now);
      return { mode: 'hard' as const };
    }

    const deleted: InventoryItem = {
      ...existing,
      deletedAt: now,
      updatedAt: now,
      syncStatus: 'PENDING_DELETE',
      localRevision: existing.localRevision + 1,
      rejectedReason: null,
    };
    tx.saveItem(deleted, null);
    recalculateAutoPriorityItems(tx, context, householdId, now);
    return { mode: 'soft' as const, item: deleted };
  });
}
