import type { receiptLines, receiptStores, receipts } from '@/src/core/database/schema';
import type { Receipt, ReceiptLine, Store } from '../domain/types';

type StoreRow = typeof receiptStores.$inferSelect;
type ReceiptRow = typeof receipts.$inferSelect;
type ReceiptLineRow = typeof receiptLines.$inferSelect;

export function storeFromRow(row: StoreRow): Store {
  return {
    id: row.id,
    householdId: row.householdId,
    name: row.name,
    normalizedName: row.normalizedName,
    createdAt: row.createdAt,
  };
}

export function storeToRow(store: Store): StoreRow {
  return {
    id: store.id,
    householdId: store.householdId,
    name: store.name,
    normalizedName: store.normalizedName,
    createdAt: store.createdAt,
  };
}

export function receiptFromRow(row: ReceiptRow): Receipt {
  return {
    id: row.id,
    householdId: row.householdId,
    storeId: row.storeId,
    storeName: row.storeName,
    purchasedAt: row.purchasedAt,
    totalCents: row.totalCents,
    rawOcrText: row.rawOcrText,
    localStatus: row.localStatus,
    serverStatus: row.serverStatus,
    parserKey: row.parserKey,
    errorReason: row.errorReason,
    localDirty: row.localDirty,
    pendingConfirmation: row.pendingConfirmation,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    confirmedAt: row.confirmedAt,
  };
}

export function receiptToRow(receipt: Receipt): ReceiptRow {
  return {
    id: receipt.id,
    householdId: receipt.householdId,
    storeId: receipt.storeId,
    storeName: receipt.storeName,
    purchasedAt: receipt.purchasedAt,
    totalCents: receipt.totalCents,
    rawOcrText: receipt.rawOcrText,
    localStatus: receipt.localStatus,
    serverStatus: receipt.serverStatus,
    parserKey: receipt.parserKey,
    errorReason: receipt.errorReason,
    localDirty: receipt.localDirty,
    pendingConfirmation: receipt.pendingConfirmation,
    createdAt: receipt.createdAt,
    updatedAt: receipt.updatedAt,
    confirmedAt: receipt.confirmedAt,
  };
}

export function receiptUpdateSet(receipt: Receipt) {
  return {
    householdId: receipt.householdId,
    storeId: receipt.storeId,
    storeName: receipt.storeName,
    purchasedAt: receipt.purchasedAt,
    totalCents: receipt.totalCents,
    rawOcrText: receipt.rawOcrText,
    localStatus: receipt.localStatus,
    serverStatus: receipt.serverStatus,
    parserKey: receipt.parserKey,
    errorReason: receipt.errorReason,
    localDirty: receipt.localDirty,
    pendingConfirmation: receipt.pendingConfirmation,
    createdAt: receipt.createdAt,
    updatedAt: receipt.updatedAt,
    confirmedAt: receipt.confirmedAt,
  };
}

export function receiptLineFromRow(row: ReceiptLineRow): ReceiptLine {
  return {
    id: row.id,
    receiptId: row.receiptId,
    lineNo: row.lineNo,
    rawText: row.rawText,
    parsedName: row.parsedName,
    quantityMilli: row.quantityMilli,
    unit: row.unit,
    unitPriceCents: row.unitPriceCents,
    totalPriceCents: row.totalPriceCents,
    matchedProductId: row.matchedProductId,
    newProductId: row.newProductId,
    newProductCatalogFoodId: row.newProductCatalogFoodId,
    newProductFoodGroup: row.newProductFoodGroup,
    location: row.location,
    printedExpiry: row.printedExpiry,
    expiresOn: row.expiresOn,
    expirySource: row.expirySource,
    lotId: row.lotId ?? null,
    movementId: row.movementId ?? null,
    lotQuantityMilli: row.lotQuantityMilli ?? null,
    lotUnit: row.lotUnit ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function receiptLineToRow(line: ReceiptLine): ReceiptLineRow {
  return {
    id: line.id,
    receiptId: line.receiptId,
    lineNo: line.lineNo,
    rawText: line.rawText,
    parsedName: line.parsedName,
    quantityMilli: line.quantityMilli,
    unit: line.unit,
    unitPriceCents: line.unitPriceCents,
    totalPriceCents: line.totalPriceCents,
    matchedProductId: line.matchedProductId,
    newProductId: line.newProductId,
    newProductCatalogFoodId: line.newProductCatalogFoodId,
    newProductFoodGroup: line.newProductFoodGroup,
    location: line.location,
    printedExpiry: line.printedExpiry,
    expiresOn: line.expiresOn,
    expirySource: line.expirySource,
    lotId: line.lotId,
    movementId: line.movementId,
    lotQuantityMilli: line.lotQuantityMilli,
    lotUnit: line.lotUnit,
    createdAt: line.createdAt,
    updatedAt: line.updatedAt,
  };
}
