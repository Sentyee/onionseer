import type { ReceiptDetailDto, ReceiptStoreDto } from './receiptApi';
import { normalizeStoreName } from './stores';
import type { Receipt, ReceiptLine, Store } from './types';

export function mapStoreDtoToLocal(dto: ReceiptStoreDto, householdId: string): Store {
  return {
    id: dto.id,
    householdId,
    name: dto.name,
    normalizedName: normalizeStoreName(dto.name),
    createdAt: dto.createdAt,
  };
}

/**
 * Convierte un detalle del servidor en filas locales preservando la revisión
 * hecha en el cliente por id de línea (ubicación, caducidad impresa/manual,
 * producto nuevo local). El servidor no conoce aún esos campos de revisión.
 */
export function mapRemoteDetailToLocal(
  householdId: string,
  detail: ReceiptDetailDto,
  existingReceipt: Receipt | null,
  existingLines: readonly ReceiptLine[],
): { receipt: Receipt; lines: ReceiptLine[] } {
  const existingById = new Map(existingLines.map((line) => [line.id, line]));
  const receipt: Receipt = {
    id: detail.id,
    householdId,
    storeId: detail.storeId,
    storeName: detail.storeName,
    purchasedAt: detail.purchasedAt,
    totalCents: detail.totalCents,
    rawOcrText: detail.rawOcrText,
    localStatus: detail.status === 'CONFIRMED' ? 'CONFIRMED' : 'PENDING_REVIEW',
    serverStatus: detail.status,
    parserKey: detail.parserKey,
    errorReason: null,
    localDirty: false,
    pendingConfirmation:
      detail.status === 'CONFIRMED' ? false : (existingReceipt?.pendingConfirmation ?? false),
    createdAt: detail.createdAt,
    updatedAt: detail.updatedAt,
    confirmedAt: detail.confirmedAt,
  };

  const lines: ReceiptLine[] = detail.lines
    .slice()
    .sort((left, right) => left.lineNo - right.lineNo)
    .map((line) => {
      const existing = existingById.get(line.id);
      const newProductId = line.matchedProductId === null ? (existing?.newProductId ?? null) : null;
      const hasNewProduct = newProductId !== null;
      return {
        id: line.id,
        receiptId: detail.id,
        lineNo: line.lineNo,
        rawText: line.rawText,
        parsedName: line.parsedName,
        quantityMilli: line.quantityMilli,
        unit: line.unit,
        unitPriceCents: line.unitPriceCents,
        totalPriceCents: line.totalPriceCents,
        matchedProductId: line.matchedProductId,
        newProductId,
        newProductCatalogFoodId: hasNewProduct ? (existing?.newProductCatalogFoodId ?? null) : null,
        newProductFoodGroup: hasNewProduct ? (existing?.newProductFoodGroup ?? null) : null,
        location: existing?.location ?? 'PANTRY',
        printedExpiry: existing?.printedExpiry ?? null,
        expiresOn: existing?.expiresOn ?? null,
        expirySource: existing?.expirySource ?? null,
        lotId: existing?.lotId ?? null,
        movementId: existing?.movementId ?? null,
        lotQuantityMilli: existing?.lotQuantityMilli ?? null,
        lotUnit: existing?.lotUnit ?? null,
        createdAt: existing?.createdAt ?? detail.createdAt,
        updatedAt: detail.updatedAt,
      };
    });

  return { receipt, lines };
}
