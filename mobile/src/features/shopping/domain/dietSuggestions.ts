import { normalizeSearchText } from '@/src/features/catalog/domain/catalog';
import { MAX_QUANTITY_MILLI } from '@/src/features/inventory/domain/quantity';
import type { InventoryContext, Product, Unit } from '@/src/features/inventory/domain/types';
import { ShoppingError } from './errors';
import type { AppStore, ShoppingItem } from './types';
import {
  validateShoppingName,
  validateShoppingQuantityMilli,
  validateShoppingUnit,
} from './validation';

/**
 * Alta de una sugerencia de dieta en la lista de la compra local (`source =
 * DIET_SUGGESTION`). Si existe un producto activo del hogar con ese alimento del
 * catálogo (o el mismo nombre normalizado) se vincula y se convierte la unidad
 * de forma exacta G↔KG / ML↔L; si no, queda como ítem sin producto con nombre
 * y unidad de la sugerencia. Reutiliza cualquier pendiente del mismo producto o
 * nombre normalizado: nunca crea duplicados.
 *
 * No recalcula automáticos y no toca los existentes: un pendiente de dieta
 * manda como cualquier no automático. Editar el ítem después lo convierte en
 * MANUAL con `updateManualShoppingItem`, y comprar/borrar/refresh funcionan
 * como con cualquier otro ítem pendiente.
 */

export interface DietSuggestionShoppingInput {
  foodCatalogId: string | null;
  name: string;
  quantityMilli: number;
  unit: Unit;
}

interface ResolvedDietSuggestionTarget {
  productId: string | null;
  name: string;
  quantityMilli: number;
  unit: Unit;
}

function convertQuantityMilli(quantityMilli: number, from: Unit, to: Unit): number | null {
  if (from === to) {
    return quantityMilli;
  }
  if ((from === 'G' && to === 'KG') || (from === 'ML' && to === 'L')) {
    const converted = Math.floor(quantityMilli / 1000 + 0.5 + 1e-9);
    return converted > 0 ? converted : null;
  }
  if ((from === 'KG' && to === 'G') || (from === 'L' && to === 'ML')) {
    const converted = quantityMilli * 1000;
    return converted <= MAX_QUANTITY_MILLI ? converted : null;
  }
  return null;
}

function findActiveProduct(
  store: AppStore,
  householdId: string,
  input: DietSuggestionShoppingInput,
): Product | null {
  const products = store.listProducts(householdId);
  const normalizedName = normalizeSearchText(input.name);
  if (input.foodCatalogId !== null) {
    const byCatalog = products.find((product) => product.catalogFoodId === input.foodCatalogId);
    if (byCatalog) {
      return byCatalog;
    }
  }
  return products.find((product) => normalizeSearchText(product.name) === normalizedName) ?? null;
}

function resolveTarget(
  store: AppStore,
  householdId: string,
  input: DietSuggestionShoppingInput,
): ResolvedDietSuggestionTarget {
  const product = findActiveProduct(store, householdId, input);
  if (product) {
    const converted = convertQuantityMilli(input.quantityMilli, input.unit, product.defaultUnit);
    if (converted !== null) {
      return {
        productId: product.id,
        name: product.name,
        quantityMilli: converted,
        unit: product.defaultUnit,
      };
    }
  }
  return {
    productId: null,
    name: input.name.trim(),
    quantityMilli: input.quantityMilli,
    unit: input.unit,
  };
}

function findPendingMatch(
  store: AppStore,
  householdId: string,
  target: ResolvedDietSuggestionTarget,
): ShoppingItem | null {
  const normalizedName = normalizeSearchText(target.name);
  return (
    store
      .listShoppingItems(householdId)
      .find(
        (item) =>
          item.householdId === householdId &&
          item.status === 'PENDING' &&
          item.deletedAt === null &&
          ((target.productId !== null && item.productId === target.productId) ||
            normalizeSearchText(item.name) === normalizedName),
      ) ?? null
  );
}

/** Pendiente que ya cubriría la sugerencia (mismo producto o nombre normalizado). */
export function findPendingShoppingItemForDietSuggestion(
  store: AppStore,
  householdId: string,
  input: DietSuggestionShoppingInput,
): ShoppingItem | null {
  return findPendingMatch(store, householdId, resolveTarget(store, householdId, input));
}

export function addDietSuggestionToShoppingList(
  store: AppStore,
  context: InventoryContext,
  householdId: string,
  input: DietSuggestionShoppingInput,
): ShoppingItem {
  return store.runInTransaction(householdId, (tx) => {
    const nameError = validateShoppingName(input.name);
    if (nameError) {
      throw new ShoppingError('validation', nameError);
    }
    const quantityError = validateShoppingQuantityMilli(input.quantityMilli);
    if (quantityError) {
      throw new ShoppingError('validation', quantityError);
    }
    if (!validateShoppingUnit(input.unit)) {
      throw new ShoppingError('validation', 'inventory.validation.unitInvalid');
    }

    const target = resolveTarget(tx, householdId, input);
    const existing = findPendingMatch(tx, householdId, target);
    if (existing) {
      return existing;
    }

    const now = context.now();
    const item: ShoppingItem = {
      id: context.newId(),
      householdId,
      productId: target.productId,
      name: target.name,
      quantityMilli: target.quantityMilli,
      unit: target.unit,
      source: 'DIET_SUGGESTION',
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
