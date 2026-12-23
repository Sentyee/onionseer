import type { inventoryItems, inventoryMovements, products } from '@/src/core/database/schema';
import type {
  InventoryItem,
  InventoryMovement,
  MovementSyncStatus,
  Product,
  SyncStatus,
} from '@/src/features/inventory/domain/types';

type ProductRow = typeof products.$inferSelect;
type ItemRow = typeof inventoryItems.$inferSelect;
type MovementRow = typeof inventoryMovements.$inferSelect;

export function productFromRow(row: ProductRow): Product {
  return {
    id: row.id,
    householdId: row.householdId,
    catalogFoodId: row.catalogFoodId,
    name: row.name,
    barcode: row.barcode,
    foodGroup: row.foodGroup,
    defaultUnit: row.defaultUnit,
    isPriority: row.isPriority,
    minQuantityMilli: row.minQuantityMilli,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt,
    syncStatus: row.syncStatus,
    localRevision: row.localRevision,
    rejectedReason: row.rejectedReason,
    everSynced: row.everSynced,
  };
}

export function productToRow(product: Product): ProductRow {
  return {
    id: product.id,
    householdId: product.householdId,
    catalogFoodId: product.catalogFoodId,
    name: product.name,
    barcode: product.barcode,
    foodGroup: product.foodGroup,
    defaultUnit: product.defaultUnit,
    isPriority: product.isPriority,
    minQuantityMilli: product.minQuantityMilli,
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
    deletedAt: product.deletedAt,
    syncStatus: product.syncStatus,
    localRevision: product.localRevision,
    rejectedReason: product.rejectedReason,
    everSynced: product.everSynced,
  };
}

export function productUpdateSet(product: Product) {
  return {
    householdId: product.householdId,
    catalogFoodId: product.catalogFoodId,
    name: product.name,
    barcode: product.barcode,
    foodGroup: product.foodGroup,
    defaultUnit: product.defaultUnit,
    isPriority: product.isPriority,
    minQuantityMilli: product.minQuantityMilli,
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
    deletedAt: product.deletedAt,
    syncStatus: product.syncStatus,
    localRevision: product.localRevision,
    rejectedReason: product.rejectedReason,
    everSynced: product.everSynced,
  };
}

export function itemFromRow(row: ItemRow): InventoryItem {
  return {
    id: row.id,
    householdId: row.householdId,
    productId: row.productId,
    kind: row.kind,
    quantityMilli: row.quantityMilli,
    unit: row.unit,
    location: row.location,
    state: row.state,
    purchasedOn: row.purchasedOn,
    printedExpiry: row.printedExpiry,
    locationSince: row.locationSince,
    openedAt: row.openedAt ?? null,
    thawedAt: row.thawedAt ?? null,
    expiresOn: row.expiresOn,
    expirySource: row.expirySource,
    recipeRef: row.recipeRef,
    portions: row.portions,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt,
    syncStatus: row.syncStatus,
    localRevision: row.localRevision,
    rejectedReason: row.rejectedReason,
    everSynced: row.everSynced,
  };
}

export function itemToRow(item: InventoryItem): ItemRow {
  return {
    id: item.id,
    householdId: item.householdId,
    productId: item.productId,
    kind: item.kind,
    quantityMilli: item.quantityMilli,
    unit: item.unit,
    location: item.location,
    state: item.state,
    purchasedOn: item.purchasedOn,
    printedExpiry: item.printedExpiry,
    locationSince: item.locationSince,
    openedAt: item.openedAt,
    thawedAt: item.thawedAt,
    expiresOn: item.expiresOn,
    expirySource: item.expirySource,
    recipeRef: item.recipeRef,
    portions: item.portions,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    deletedAt: item.deletedAt,
    syncStatus: item.syncStatus,
    localRevision: item.localRevision,
    rejectedReason: item.rejectedReason,
    everSynced: item.everSynced,
  };
}

export function itemUpdateSet(item: InventoryItem) {
  return {
    householdId: item.householdId,
    productId: item.productId,
    kind: item.kind,
    quantityMilli: item.quantityMilli,
    unit: item.unit,
    location: item.location,
    state: item.state,
    purchasedOn: item.purchasedOn,
    printedExpiry: item.printedExpiry,
    locationSince: item.locationSince,
    openedAt: item.openedAt,
    thawedAt: item.thawedAt,
    expiresOn: item.expiresOn,
    expirySource: item.expirySource,
    recipeRef: item.recipeRef,
    portions: item.portions,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    deletedAt: item.deletedAt,
    syncStatus: item.syncStatus,
    localRevision: item.localRevision,
    rejectedReason: item.rejectedReason,
    everSynced: item.everSynced,
  };
}

function movementSyncStatusFromRow(status: SyncStatus): MovementSyncStatus {
  if (status === 'PENDING_DELETE') {
    // El CHECK de la tabla lo impide; si aparece, la base está corrupta.
    throw new Error('Los movimientos no pueden estar PENDING_DELETE');
  }
  return status;
}

export function movementFromRow(row: MovementRow): InventoryMovement {
  return {
    id: row.id,
    householdId: row.householdId,
    itemId: row.itemId,
    userId: row.userId,
    type: row.type,
    quantityDeltaMilli: row.quantityDeltaMilli,
    fromLocation: row.fromLocation,
    toLocation: row.toLocation,
    reason: row.reason,
    createdAt: row.createdAt,
    syncStatus: movementSyncStatusFromRow(row.syncStatus),
    rejectedReason: row.rejectedReason,
  };
}

export function movementToRow(movement: InventoryMovement): MovementRow {
  return {
    id: movement.id,
    householdId: movement.householdId,
    itemId: movement.itemId,
    userId: movement.userId,
    type: movement.type,
    quantityDeltaMilli: movement.quantityDeltaMilli,
    fromLocation: movement.fromLocation,
    toLocation: movement.toLocation,
    reason: movement.reason,
    createdAt: movement.createdAt,
    syncStatus: movement.syncStatus,
    rejectedReason: movement.rejectedReason,
  };
}
