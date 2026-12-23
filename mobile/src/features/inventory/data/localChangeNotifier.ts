import type { AppStore } from '@/src/features/shopping/domain/types';

/**
 * Envuelve el repositorio local para avisar de las escrituras hechas desde la
 * UI (casos de uso). Las escrituras del motor de sync van por el
 * SyncRepository directamente, así que no disparan este notificador.
 *
 * `runInTransaction` notifica una sola vez, después de confirmar: las
 * escrituras internas de la transacción usan el store crudo y no notifican.
 */
export function withLocalChangeNotifier(
  store: AppStore,
  onLocalChange: (householdId: string) => void,
): AppStore {
  return {
    listProducts: (householdId) => store.listProducts(householdId),
    getProduct: (householdId, productId) => store.getProduct(householdId, productId),
    listItems: (householdId, location) => store.listItems(householdId, location),
    getItem: (householdId, itemId) => store.getItem(householdId, itemId),
    countActiveItems: (householdId, productId) => store.countActiveItems(householdId, productId),
    countPendingChanges: (householdId) => store.countPendingChanges(householdId),
    countRejectedChanges: (householdId) => store.countRejectedChanges(householdId),
    listShoppingItems: (householdId) => store.listShoppingItems(householdId),
    getShoppingItem: (householdId, itemId) => store.getShoppingItem(householdId, itemId),

    saveProduct: (product) => {
      store.saveProduct(product);
      onLocalChange(product.householdId);
    },

    saveItem: (item, movement) => {
      store.saveItem(item, movement);
      onLocalChange(item.householdId);
    },

    saveProductAndItem: (product, item, movement) => {
      store.saveProductAndItem(product, item, movement);
      onLocalChange(product.householdId);
    },

    deleteItemHard: (householdId, itemId) => {
      store.deleteItemHard(householdId, itemId);
      onLocalChange(householdId);
    },

    deleteProductHard: (householdId, productId) => {
      store.deleteProductHard(householdId, productId);
      onLocalChange(householdId);
    },

    saveShoppingItem: (item) => {
      store.saveShoppingItem(item);
      onLocalChange(item.householdId);
    },

    deleteShoppingItemHard: (householdId, itemId) => {
      store.deleteShoppingItemHard(householdId, itemId);
      onLocalChange(householdId);
    },

    runInTransaction: (householdId, work) => {
      const result = store.runInTransaction(householdId, (tx) => work(tx));
      onLocalChange(householdId);
      return result;
    },
  };
}
