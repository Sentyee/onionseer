import type { shoppingItems } from '@/src/core/database/schema';
import type { ShoppingItem } from '../domain/types';

type ShoppingItemRow = typeof shoppingItems.$inferSelect;

export function shoppingItemFromRow(row: ShoppingItemRow): ShoppingItem {
  return {
    id: row.id,
    householdId: row.householdId,
    productId: row.productId,
    name: row.name,
    quantityMilli: row.quantityMilli,
    unit: row.unit,
    source: row.source,
    status: row.status,
    addedBy: row.addedBy,
    boughtBy: row.boughtBy,
    boughtAt: row.boughtAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt,
    syncStatus: row.syncStatus,
    localRevision: row.localRevision,
    rejectedReason: row.rejectedReason,
    everSynced: row.everSynced,
  };
}

export function shoppingItemToRow(item: ShoppingItem): ShoppingItemRow {
  return {
    id: item.id,
    householdId: item.householdId,
    productId: item.productId,
    name: item.name,
    quantityMilli: item.quantityMilli,
    unit: item.unit,
    source: item.source,
    status: item.status,
    addedBy: item.addedBy,
    boughtBy: item.boughtBy,
    boughtAt: item.boughtAt,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    deletedAt: item.deletedAt,
    syncStatus: item.syncStatus,
    localRevision: item.localRevision,
    rejectedReason: item.rejectedReason,
    everSynced: item.everSynced,
  };
}

export function shoppingItemUpdateSet(item: ShoppingItem) {
  return {
    householdId: item.householdId,
    productId: item.productId,
    name: item.name,
    quantityMilli: item.quantityMilli,
    unit: item.unit,
    source: item.source,
    status: item.status,
    addedBy: item.addedBy,
    boughtBy: item.boughtBy,
    boughtAt: item.boughtAt,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    deletedAt: item.deletedAt,
    syncStatus: item.syncStatus,
    localRevision: item.localRevision,
    rejectedReason: item.rejectedReason,
    everSynced: item.everSynced,
  };
}
