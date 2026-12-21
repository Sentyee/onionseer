import type { InventoryItem, InventoryStore, Location } from './types';

export interface InventoryListItem {
  item: InventoryItem;
  productName: string | null;
}

/**
 * Lista los lotes activos de una ubicación con búsqueda por nombre de producto
 * o notas/receta. Ordena por caducidad más próxima primero (los lotes sin
 * caducidad van al final) y luego por fecha de creación.
 */
export function listVisibleItems(
  store: InventoryStore,
  householdId: string,
  location: Location,
  query = '',
): InventoryListItem[] {
  const productsById = new Map(
    store.listProducts(householdId).map((product) => [product.id, product]),
  );
  const needle = query.trim().toLowerCase();
  return store
    .listItems(householdId, location)
    .map((item) => ({
      item,
      productName: item.productId ? (productsById.get(item.productId)?.name ?? null) : null,
    }))
    .filter(({ item, productName }) => {
      if (needle.length === 0) {
        return true;
      }
      const inProduct = productName?.toLowerCase().includes(needle) ?? false;
      const inNotes = item.recipeRef?.toLowerCase().includes(needle) ?? false;
      return inProduct || inNotes;
    })
    .sort((left, right) => {
      const leftExpiry = left.item.expiresOn;
      const rightExpiry = right.item.expiresOn;
      if (leftExpiry && rightExpiry && leftExpiry !== rightExpiry) {
        return leftExpiry.localeCompare(rightExpiry);
      }
      if (leftExpiry && !rightExpiry) {
        return -1;
      }
      if (!leftExpiry && rightExpiry) {
        return 1;
      }
      return left.item.createdAt.localeCompare(right.item.createdAt);
    });
}

export type ProvisionalSyncStatus = 'offline' | 'pending' | 'up_to_date';

/** Estado provisional del indicador de sincronización (2d lo sustituirá). */
export function provisionalSyncStatus(
  pendingCount: number,
  isOnline: boolean,
): ProvisionalSyncStatus {
  if (!isOnline) {
    return 'offline';
  }
  return pendingCount > 0 ? 'pending' : 'up_to_date';
}
