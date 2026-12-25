import type { FoodGroup } from '@/src/features/catalog/domain/catalog';
import type { ExpirySource, Location, Unit } from '@/src/features/inventory/domain/types';

export const RECEIPT_LOCAL_STATUSES = [
  'PENDING_PARSE',
  'PENDING_REVIEW',
  'CONFIRM_PENDING',
  'CONFIRMED',
  'ERROR',
] as const;
export type ReceiptLocalStatus = (typeof RECEIPT_LOCAL_STATUSES)[number];

export const RECEIPT_SERVER_STATUSES = ['PENDING_REVIEW', 'CONFIRMED'] as const;
export type ReceiptServerStatus = (typeof RECEIPT_SERVER_STATUSES)[number];

export interface Store {
  id: string;
  householdId: string;
  name: string;
  normalizedName: string;
  createdAt: string;
}

/**
 * Ticket local (caché y borrador). Importes en céntimos enteros y cantidades
 * en milésimas. `localStatus` manda en la UI; `serverStatus` refleja lo que
 * conoce el backend; `localDirty` marca ediciones locales aún no enviadas.
 */
export interface Receipt {
  id: string;
  householdId: string;
  storeId: string | null;
  storeName: string | null;
  purchasedAt: string | null;
  totalCents: number | null;
  rawOcrText: string;
  localStatus: ReceiptLocalStatus;
  serverStatus: ReceiptServerStatus | null;
  parserKey: string | null;
  errorReason: string | null;
  localDirty: boolean;
  pendingConfirmation: boolean;
  createdAt: string;
  updatedAt: string;
  confirmedAt: string | null;
}

export interface ReceiptLine {
  id: string;
  receiptId: string;
  lineNo: number;
  rawText: string | null;
  parsedName: string;
  quantityMilli: number;
  unit: Unit;
  unitPriceCents: number | null;
  totalPriceCents: number;
  matchedProductId: string | null;
  /** Producto nuevo local con UUID de cliente; se crea al confirmar (tramo 7d). */
  newProductId: string | null;
  newProductCatalogFoodId: string | null;
  newProductFoodGroup: FoodGroup | null;
  location: Location;
  printedExpiry: string | null;
  expiresOn: string | null;
  expirySource: ExpirySource | null;
  /** UUID de cliente del lote y movimiento ADD creados en la confirmación local. */
  lotId: string | null;
  movementId: string | null;
  /** Cantidad ya convertida a la unidad por defecto del producto. */
  lotQuantityMilli: number | null;
  lotUnit: Unit | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReceiptWithLines {
  receipt: Receipt;
  lines: ReceiptLine[];
}

export function isReceiptLocalStatus(value: unknown): value is ReceiptLocalStatus {
  return typeof value === 'string' && (RECEIPT_LOCAL_STATUSES as readonly string[]).includes(value);
}

export function isReceiptServerStatus(value: unknown): value is ReceiptServerStatus {
  return (
    typeof value === 'string' && (RECEIPT_SERVER_STATUSES as readonly string[]).includes(value)
  );
}
