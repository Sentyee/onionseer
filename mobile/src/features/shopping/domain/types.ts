import type {
  InventoryItem,
  InventoryMovement,
  InventoryStore,
  Location,
  Product,
  ProductInput,
  Unit,
  SyncStatus,
} from '@/src/features/inventory/domain/types';

export const SHOPPING_SOURCES = ['AUTO_PRIORITY', 'MANUAL', 'RECIPE', 'DIET_SUGGESTION'] as const;
export type ShoppingSource = (typeof SHOPPING_SOURCES)[number];

export const SHOPPING_STATUSES = ['PENDING', 'BOUGHT'] as const;
export type ShoppingStatus = (typeof SHOPPING_STATUSES)[number];

/** Ítem de la lista de la compra tal y como se guarda en SQLite. */
export interface ShoppingItem {
  id: string;
  householdId: string;
  productId: string | null;
  name: string;
  quantityMilli: number;
  unit: Unit;
  source: ShoppingSource;
  status: ShoppingStatus;
  addedBy: string | null;
  boughtBy: string | null;
  boughtAt: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  syncStatus: SyncStatus;
  localRevision: number;
  rejectedReason: string | null;
  everSynced: boolean;
}

export interface ManualShoppingItemInput {
  productId?: string | null;
  name: string;
  quantityMilli: number;
  unit: Unit;
}

export interface BuyShoppingItemInput {
  quantityMilli: number;
  location: Location | null;
  purchasedOn?: string | null;
  printedExpiry?: string | null;
  /** Solo se usa si `expiryEdited` es true (caducidad manual del usuario). */
  expiresOn?: string | null;
  expiryEdited?: boolean;
  /**
   * Si el ítem no tenía producto, debe venir exactamente uno de `productId`
   * (producto activo existente) o `newProduct` (se crea en la misma transacción).
   */
  productId?: string | null;
  newProduct?: ProductInput | null;
}

export interface BuyShoppingItemResult {
  shoppingItem: ShoppingItem;
  item: InventoryItem;
  movement: InventoryMovement;
  product: Product;
  createdProduct: Product | null;
}

export type DeleteShoppingItemResult = { mode: 'hard' } | { mode: 'soft'; item: ShoppingItem };

/** Contrato local de la lista de la compra. */
export interface ShoppingStore {
  listShoppingItems(householdId: string): ShoppingItem[];
  getShoppingItem(householdId: string, itemId: string): ShoppingItem | null;
  saveShoppingItem(item: ShoppingItem): void;
  deleteShoppingItemHard(householdId: string, itemId: string): void;
}

/**
 * Repositorio local completo de la app (inventario + lista) con transacciones
 * compartidas: una escritura de inventario y el recálculo de la lista pueden
 * confirmarse o deshacerse juntos.
 */
export interface AppStore extends InventoryStore, ShoppingStore {
  runInTransaction<T>(householdId: string, work: (store: AppStore) => T): T;
}

export function isShoppingSource(value: unknown): value is ShoppingSource {
  return typeof value === 'string' && (SHOPPING_SOURCES as readonly string[]).includes(value);
}

export function isShoppingStatus(value: unknown): value is ShoppingStatus {
  return typeof value === 'string' && (SHOPPING_STATUSES as readonly string[]).includes(value);
}
