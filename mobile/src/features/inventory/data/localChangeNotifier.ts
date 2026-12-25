import type { AppStore } from '@/src/features/shopping/domain/types';

type LocalDataChangeListener = (householdId: string) => void;
const localDataChangeListeners = new Set<LocalDataChangeListener>();

/**
 * Suscripción de solo lectura a las escrituras locales hechas desde la UI
 * (inventario y lista). Las pantallas offline-first la usan para recalcular
 * sin red cuando cambia SQLite.
 */
export function subscribeLocalDataChanges(listener: LocalDataChangeListener): () => void {
  localDataChangeListeners.add(listener);
  return () => {
    localDataChangeListeners.delete(listener);
  };
}

function notifyLocalDataChanged(householdId: string): void {
  for (const listener of [...localDataChangeListeners]) {
    try {
      listener(householdId);
    } catch {
      // Un suscriptor roto no debe afectar a la escritura ya confirmada.
    }
  }
}

/** Avisa a las pantallas offline-first de una escritura local (p. ej. tickets). */
export function announceLocalDataChange(householdId: string): void {
  notifyLocalDataChanged(householdId);
}

/**
 * Envuelve el repositorio local para avisar de las escrituras hechas desde la
 * UI (casos de uso). Las escrituras del motor de sync van por el
 * SyncRepository directamente, así que no disparan este notificador.
 *
 * `runInTransaction` notifica una sola vez, después de confirmar: las
 * escrituras internas de la transacción usan el store crudo y no notifican.
 * Además del aviso de sync/UX, emite el cambio local a suscriptores offline.
 */
export function withLocalChangeNotifier(
  store: AppStore,
  onLocalChange: (householdId: string) => void,
): AppStore {
  const announce = (householdId: string) => {
    onLocalChange(householdId);
    notifyLocalDataChanged(householdId);
  };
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
      announce(product.householdId);
    },

    saveItem: (item, movement) => {
      store.saveItem(item, movement);
      announce(item.householdId);
    },

    saveProductAndItem: (product, item, movement) => {
      store.saveProductAndItem(product, item, movement);
      announce(product.householdId);
    },

    deleteItemHard: (householdId, itemId) => {
      store.deleteItemHard(householdId, itemId);
      announce(householdId);
    },

    deleteProductHard: (householdId, productId) => {
      store.deleteProductHard(householdId, productId);
      announce(householdId);
    },

    saveShoppingItem: (item) => {
      store.saveShoppingItem(item);
      announce(item.householdId);
    },

    deleteShoppingItemHard: (householdId, itemId) => {
      store.deleteShoppingItemHard(householdId, itemId);
      announce(householdId);
    },

    runInTransaction: (householdId, work) => {
      const result = store.runInTransaction(householdId, (tx) => work(tx));
      announce(householdId);
      return result;
    },
  };
}
