import type {
  InventoryItem,
  InventoryMovement,
  InventoryStore,
  Product,
} from '@/src/features/inventory/domain/types';

/**
 * Envuelve el repositorio de inventario para avisar de las escrituras hechas
 * desde la UI (casos de uso). Las escrituras del motor de sync van por el
 * SyncRepository directamente, así que no disparan este notificador.
 */
export function withLocalChangeNotifier(
  store: InventoryStore,
  onLocalChange: (householdId: string) => void,
): InventoryStore {
  return {
    listProducts: (householdId) => store.listProducts(householdId),
    getProduct: (householdId, productId) => store.getProduct(householdId, productId),
    listItems: (householdId, location) => store.listItems(householdId, location),
    getItem: (householdId, itemId) => store.getItem(householdId, itemId),
    countActiveItems: (householdId, productId) => store.countActiveItems(householdId, productId),
    countPendingChanges: (householdId) => store.countPendingChanges(householdId),
    countRejectedChanges: (householdId) => store.countRejectedChanges(householdId),

    saveProduct(product: Product): void {
      store.saveProduct(product);
      onLocalChange(product.householdId);
    },

    saveItem(item: InventoryItem, movement: InventoryMovement | null): void {
      store.saveItem(item, movement);
      onLocalChange(item.householdId);
    },

    saveProductAndItem(
      product: Product,
      item: InventoryItem,
      movement: InventoryMovement | null,
    ): void {
      store.saveProductAndItem(product, item, movement);
      onLocalChange(product.householdId);
    },

    deleteItemHard(householdId: string, itemId: string): void {
      store.deleteItemHard(householdId, itemId);
      onLocalChange(householdId);
    },

    deleteProductHard(householdId: string, productId: string): void {
      store.deleteProductHard(householdId, productId);
      onLocalChange(householdId);
    },
  };
}
