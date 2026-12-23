import type { FoodGroup } from '@/src/features/catalog/domain/catalog';
import type {
  InventoryItem,
  InventoryMovement,
  Product,
} from '@/src/features/inventory/domain/types';
import type { ShoppingItem } from '@/src/features/shopping/domain/types';

export const SYNC_ENTITIES = [
  'product',
  'inventory_item',
  'inventory_movement',
  'shopping_item',
] as const;
export type SyncEntity = (typeof SYNC_ENTITIES)[number];

export const SYNC_OPERATIONS = ['UPSERT', 'DELETE'] as const;
export type SyncOperation = (typeof SYNC_OPERATIONS)[number];

export const SYNC_RESULT_STATUSES = ['APPLIED', 'REJECTED'] as const;
export type SyncResultStatus = (typeof SYNC_RESULT_STATUSES)[number];

/** Producto tal y como lo devuelve el pull, ya con cantidades en milésimas. */
export interface RemoteProduct {
  id: string;
  catalogFoodId: string | null;
  name: string;
  barcode: string | null;
  foodGroup: FoodGroup | null;
  defaultUnit: Product['defaultUnit'];
  isPriority: boolean;
  minQuantityMilli: number | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

/** Lote tal y como lo devuelve el pull, ya con cantidades en milésimas. */
export interface RemoteItem {
  id: string;
  productId: string | null;
  kind: InventoryItem['kind'];
  quantityMilli: number;
  unit: InventoryItem['unit'];
  location: InventoryItem['location'];
  state: InventoryItem['state'];
  purchasedOn: string | null;
  printedExpiry: string | null;
  locationSince: string;
  openedAt: string | null;
  thawedAt: string | null;
  expiresOn: string | null;
  expirySource: InventoryItem['expirySource'];
  recipeRef: string | null;
  portions: number | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

/** Movimiento tal y como lo devuelve el pull, ya con cantidades en milésimas. */
export interface RemoteMovement {
  id: string;
  itemId: string;
  userId: string | null;
  type: InventoryMovement['type'];
  quantityDeltaMilli: number | null;
  fromLocation: InventoryMovement['fromLocation'];
  toLocation: InventoryMovement['toLocation'];
  reason: string | null;
  createdAt: string;
}

/** Ítem de la lista tal y como lo devuelve el pull (cantidad en milésimas). */
export interface RemoteShoppingItem {
  id: string;
  productId: string | null;
  name: string;
  quantityMilli: number;
  unit: ShoppingItem['unit'];
  source: ShoppingItem['source'];
  status: ShoppingItem['status'];
  addedBy: string | null;
  boughtBy: string | null;
  boughtAt: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export type PullChange =
  | {
      entity: 'product';
      id: string;
      operation: SyncOperation;
      product: RemoteProduct;
    }
  | {
      entity: 'inventory_item';
      id: string;
      operation: SyncOperation;
      item: RemoteItem;
    }
  | {
      entity: 'inventory_movement';
      id: string;
      operation: SyncOperation;
      movement: RemoteMovement;
    }
  | {
      entity: 'shopping_item';
      id: string;
      operation: SyncOperation;
      shoppingItem: RemoteShoppingItem;
    };

export interface PullResponse {
  changes: PullChange[];
  nextCursor: string | null;
}

export type PushPayload = Record<string, unknown> | null;

export interface PushChangeRequest {
  entity: SyncEntity;
  id: string;
  operation: SyncOperation;
  payload: PushPayload;
}

export interface PushResult {
  entity: SyncEntity;
  id: string;
  status: SyncResultStatus;
  reason: string | null;
}

export interface SyncApi {
  pull(householdId: string, since: string | null): Promise<PullResponse>;
  push(householdId: string, changes: readonly PushChangeRequest[]): Promise<PushResult[]>;
}

/** Cambio pendiente con el snapshot de revisión que se envió al servidor. */
export type PendingSyncChange =
  | {
      entity: 'product';
      id: string;
      operation: SyncOperation;
      revision: number;
      product: Product;
    }
  | {
      entity: 'inventory_item';
      id: string;
      operation: SyncOperation;
      revision: number;
      item: InventoryItem;
    }
  | {
      entity: 'inventory_movement';
      id: string;
      operation: 'UPSERT';
      revision: null;
      movement: InventoryMovement;
    }
  | {
      entity: 'shopping_item';
      id: string;
      operation: SyncOperation;
      revision: number;
      shoppingItem: ShoppingItem;
    };

export interface PushResultMark {
  entity: SyncEntity;
  id: string;
  operation: SyncOperation;
  revision: number | null;
  status: SyncResultStatus;
  reason: string | null;
}

export interface SyncState {
  cursor: string | null;
  lastSyncedAt: string | null;
}

export interface ApplyPullParams {
  changes: readonly PullChange[];
  nextCursor: string | null;
  lastSyncedAt: string;
  /** true cuando el pull es completo (sin cursor): limpia fantasmas REJECTED. */
  fullPull: boolean;
}

export interface PullApplySummary {
  ghostsRemoved: number;
}

export interface SyncRepository {
  listPendingChanges(householdId: string): PendingSyncChange[];
  countPendingChanges(householdId: string): number;
  countRejectedChanges(householdId: string): number;
  getSyncState(householdId: string): SyncState;
  saveSyncState(householdId: string, state: SyncState): void;
  clearCursor(householdId: string): void;
  applyPushResults(householdId: string, results: readonly PushResultMark[]): void;
  applyPull(householdId: string, params: ApplyPullParams): PullApplySummary;
  isHouseholdPresent(householdId: string): boolean;
}

export function isSyncEntity(value: unknown): value is SyncEntity {
  return typeof value === 'string' && (SYNC_ENTITIES as readonly string[]).includes(value);
}

export function isSyncOperation(value: unknown): value is SyncOperation {
  return typeof value === 'string' && (SYNC_OPERATIONS as readonly string[]).includes(value);
}
