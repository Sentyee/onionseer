import { LOCATIONS } from '@/src/features/inventory/domain/types';
import type {
  InventoryContext,
  InventoryItem,
  Product,
} from '@/src/features/inventory/domain/types';
import type { AppStore, ShoppingItem } from './types';

export interface AutoPriorityPlanInput {
  householdId: string;
  products: readonly Product[];
  items: readonly InventoryItem[];
  shoppingItems: readonly ShoppingItem[];
  now: string;
  newId: () => string;
}

export interface AutoPriorityPlan {
  /** Altas, ediciones y borrados lógicos que se guardan con saveShoppingItem. */
  upserts: ShoppingItem[];
  /** Ítems nunca sincronizados que se borran físicamente en local. */
  hardDeletes: string[];
}

function scheduleDelete(
  item: ShoppingItem,
  now: string,
  plan: Pick<AutoPriorityPlan, 'upserts' | 'hardDeletes'>,
): void {
  if (!item.everSynced) {
    plan.hardDeletes.push(item.id);
    return;
  }
  plan.upserts.push({
    ...item,
    deletedAt: now,
    updatedAt: now,
    syncStatus: 'PENDING_DELETE',
    localRevision: item.localRevision + 1,
    rejectedReason: null,
  });
}

/**
 * Calcula la lista de cambios para que exista un AUTO_PRIORITY pendiente por
 * producto exactamente cuando el producto está activo, es prioritario y su
 * stock (lotes activos INGREDIENTE con la unidad exacta del producto, en todas
 * las ubicaciones) es menor que el mínimo.
 *
 * - Un pendiente no automático del mismo producto manda: cancela el automático
 *   y bloquea su creación/actualización.
 * - Si el automático sigue haciendo falta se conserva su UUID y solo se toca
 *   `updated_at` si cambia nombre, cantidad o unidad.
 * - Un automático que sobra se borra lógico si ya se sincronizó y físico si
 *   nunca salió del móvil.
 */
export function planAutoPriorityRecalculation(input: AutoPriorityPlanInput): AutoPriorityPlan {
  const plan: AutoPriorityPlan = { upserts: [], hardDeletes: [] };

  const priorityProducts = input.products.filter(
    (product) =>
      product.householdId === input.householdId &&
      product.deletedAt === null &&
      product.isPriority &&
      product.minQuantityMilli !== null,
  );
  const priorityById = new Map(priorityProducts.map((product) => [product.id, product]));

  const stockByProduct = new Map<string, number>();
  for (const product of priorityProducts) {
    let stock = 0;
    for (const item of input.items) {
      if (
        item.householdId === product.householdId &&
        item.deletedAt === null &&
        item.kind === 'INGREDIENT' &&
        item.productId === product.id &&
        item.unit === product.defaultUnit
      ) {
        stock += item.quantityMilli;
      }
    }
    stockByProduct.set(product.id, stock);
  }

  const pending = input.shoppingItems.filter(
    (item) =>
      item.householdId === input.householdId &&
      item.status === 'PENDING' &&
      item.deletedAt === null,
  );
  const pendingByProduct = new Map<string, ShoppingItem[]>();
  for (const item of pending) {
    if (item.productId === null) {
      continue;
    }
    const siblings = pendingByProduct.get(item.productId) ?? [];
    siblings.push(item);
    pendingByProduct.set(item.productId, siblings);
  }

  const deletedAutoIds = new Set<string>();

  // Cancela los automáticos que ya no proceden: producto borrado/no prioritario,
  // stock suficiente o un pendiente manual del mismo producto que manda.
  for (const item of pending) {
    if (item.source !== 'AUTO_PRIORITY') {
      continue;
    }
    const product = item.productId === null ? null : (priorityById.get(item.productId) ?? null);
    const siblings = item.productId === null ? [] : (pendingByProduct.get(item.productId) ?? []);
    const hasManual = siblings.some(
      (sibling) => sibling.id !== item.id && sibling.source !== 'AUTO_PRIORITY',
    );
    const stock = product ? (stockByProduct.get(product.id) ?? 0) : 0;
    const stillNeeded =
      product !== null &&
      product.minQuantityMilli !== null &&
      !hasManual &&
      stock < product.minQuantityMilli;
    if (!stillNeeded) {
      scheduleDelete(item, input.now, plan);
      deletedAutoIds.add(item.id);
    }
  }

  for (const product of priorityProducts) {
    const minQuantity = product.minQuantityMilli;
    if (minQuantity === null) {
      continue;
    }
    const stock = stockByProduct.get(product.id) ?? 0;
    if (stock >= minQuantity) {
      continue;
    }
    const siblings = pendingByProduct.get(product.id) ?? [];
    if (siblings.some((sibling) => sibling.source !== 'AUTO_PRIORITY')) {
      continue;
    }
    const activeAutos = siblings.filter(
      (sibling) => sibling.source === 'AUTO_PRIORITY' && !deletedAutoIds.has(sibling.id),
    );
    for (const extra of activeAutos.slice(1)) {
      scheduleDelete(extra, input.now, plan);
      deletedAutoIds.add(extra.id);
    }
    const needed = minQuantity - stock;
    const existing = activeAutos[0];
    if (!existing) {
      plan.upserts.push({
        id: input.newId(),
        householdId: input.householdId,
        productId: product.id,
        name: product.name,
        quantityMilli: needed,
        unit: product.defaultUnit,
        source: 'AUTO_PRIORITY',
        status: 'PENDING',
        addedBy: null,
        boughtBy: null,
        boughtAt: null,
        createdAt: input.now,
        updatedAt: input.now,
        deletedAt: null,
        syncStatus: 'PENDING_UPSERT',
        localRevision: 1,
        rejectedReason: null,
        everSynced: false,
      });
      continue;
    }
    const changed =
      existing.name !== product.name ||
      existing.quantityMilli !== needed ||
      existing.unit !== product.defaultUnit;
    if (changed) {
      plan.upserts.push({
        ...existing,
        name: product.name,
        quantityMilli: needed,
        unit: product.defaultUnit,
        updatedAt: input.now,
        syncStatus: 'PENDING_UPSERT',
        localRevision: existing.localRevision + 1,
        rejectedReason: null,
      });
    }
  }

  return plan;
}

/**
 * Recalcula y aplica los cambios sobre el store (normalmente dentro de la
 * transacción compartida de una mutación de inventario o producto).
 */
export function recalculateAutoPriorityItems(
  store: AppStore,
  context: InventoryContext,
  householdId: string,
  now: string = context.now(),
): AutoPriorityPlan {
  const products = store.listProducts(householdId);
  const items: InventoryItem[] = [];
  for (const location of LOCATIONS) {
    items.push(...store.listItems(householdId, location));
  }
  const plan = planAutoPriorityRecalculation({
    householdId,
    products,
    items,
    shoppingItems: store.listShoppingItems(householdId),
    now,
    newId: context.newId,
  });
  for (const id of plan.hardDeletes) {
    store.deleteShoppingItemHard(householdId, id);
  }
  for (const item of plan.upserts) {
    store.saveShoppingItem(item);
  }
  return plan;
}
