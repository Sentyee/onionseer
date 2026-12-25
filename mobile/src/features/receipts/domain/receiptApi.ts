import { isValidIsoCalendarDate } from '@/src/features/inventory/domain/expiry/expiry';
import {
  formatMilliToQuantity,
  isValidQuantityMilli,
  parseQuantityToMilli,
} from '@/src/features/inventory/domain/quantity';
import {
  isUnit,
  type ExpirySource,
  type Location,
  type Unit,
} from '@/src/features/inventory/domain/types';
import { centsToPlainDecimal, MAX_MONEY_CENTS, parseApiMoneyToCents } from './money';
import {
  isReceiptServerStatus,
  type Receipt,
  type ReceiptLine,
  type ReceiptServerStatus,
  type Store,
} from './types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireString(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`${label} inválido`);
  }
  return value;
}

function nullableString(value: unknown, label: string): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value !== 'string') {
    throw new Error(`${label} inválido`);
  }
  return value;
}

function requireInstant(value: unknown, label: string): string {
  const text = requireString(value, label);
  if (Number.isNaN(Date.parse(text))) {
    throw new Error(`${label} inválido`);
  }
  return text;
}

function nullableInstant(value: unknown, label: string): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  return requireInstant(value, label);
}

function nullableDate(value: unknown, label: string): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value !== 'string' || !isValidIsoCalendarDate(value)) {
    throw new Error(`${label} inválido`);
  }
  return value;
}

function parseApiQuantityToMilli(value: unknown): number {
  let text: string;
  if (typeof value === 'number' && Number.isFinite(value)) {
    text = String(value);
  } else if (typeof value === 'string') {
    text = value.trim();
  } else {
    throw new Error('Cantidad inválida');
  }
  if (text.length === 0 || text.startsWith('-')) {
    throw new Error('Cantidad inválida');
  }
  if (/^\d+\.\d{1,3}$/.test(text)) {
    text = text.replace('.', ',');
  }
  const milli = parseQuantityToMilli(text);
  if (milli === null) {
    throw new Error('Cantidad inválida');
  }
  return milli;
}

function nullableMoneyCents(value: unknown, label: string): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  const cents = parseApiMoneyToCents(value);
  if (cents === null || cents > MAX_MONEY_CENTS) {
    throw new Error(`${label} inválido`);
  }
  return cents;
}

function requirePositiveMoneyCents(value: unknown, label: string): number {
  const cents = parseApiMoneyToCents(value);
  if (cents === null || cents <= 0 || cents > MAX_MONEY_CENTS) {
    throw new Error(`${label} inválido`);
  }
  return cents;
}

function requireUnit(value: unknown): Unit {
  if (!isUnit(value)) {
    throw new Error('Unidad inválida');
  }
  return value;
}

function requireServerStatus(value: unknown): ReceiptServerStatus {
  if (!isReceiptServerStatus(value)) {
    throw new Error('Estado de ticket inválido');
  }
  return value;
}

export interface ReceiptStoreDto {
  id: string;
  name: string;
  createdAt: string;
}

export function parseStore(value: unknown): ReceiptStoreDto {
  if (!isRecord(value)) {
    throw new Error('Tienda inválida');
  }
  return {
    id: requireString(value.id, 'id'),
    name: requireString(value.name, 'name'),
    createdAt: requireInstant(value.createdAt, 'createdAt'),
  };
}

export function parseStoresResponse(value: unknown): ReceiptStoreDto[] {
  if (!Array.isArray(value)) {
    throw new Error('Respuesta de tiendas inválida');
  }
  return value.map(parseStore);
}

export interface ReceiptLineDto {
  id: string;
  lineNo: number;
  rawText: string | null;
  parsedName: string;
  quantityMilli: number;
  unit: Unit;
  unitPriceCents: number | null;
  totalPriceCents: number;
  matchedProductId: string | null;
}

function parseLine(value: unknown): ReceiptLineDto {
  if (!isRecord(value)) {
    throw new Error('Línea de ticket inválida');
  }
  if (typeof value.lineNo !== 'number' || !Number.isInteger(value.lineNo) || value.lineNo < 0) {
    throw new Error('Número de línea inválido');
  }
  return {
    id: requireString(value.id, 'id'),
    lineNo: value.lineNo,
    rawText: nullableString(value.rawText, 'rawText'),
    parsedName: typeof value.parsedName === 'string' ? value.parsedName : '',
    quantityMilli: parseApiQuantityToMilli(value.quantity),
    unit: requireUnit(value.unit),
    unitPriceCents: nullableMoneyCents(value.unitPrice, 'unitPrice'),
    totalPriceCents: requirePositiveMoneyCents(value.totalPrice, 'totalPrice'),
    matchedProductId: nullableString(value.matchedProductId, 'matchedProductId'),
  };
}

export interface ReceiptDetailDto {
  id: string;
  storeId: string | null;
  storeName: string | null;
  purchasedAt: string | null;
  totalCents: number | null;
  rawOcrText: string;
  status: ReceiptServerStatus;
  parserKey: string | null;
  uploadedBy: string | null;
  confirmedBy: string | null;
  createdAt: string;
  updatedAt: string;
  confirmedAt: string | null;
  lines: ReceiptLineDto[];
}

export function parseReceiptDetail(value: unknown): ReceiptDetailDto {
  if (!isRecord(value) || !Array.isArray(value.lines)) {
    throw new Error('Detalle de ticket inválido');
  }
  const totalCents = nullableMoneyCents(value.total, 'total');
  if (totalCents !== null && totalCents <= 0) {
    throw new Error('Total inválido');
  }
  return {
    id: requireString(value.id, 'id'),
    storeId: nullableString(value.storeId, 'storeId'),
    storeName: nullableString(value.storeName, 'storeName'),
    purchasedAt: nullableDate(value.purchasedAt, 'purchasedAt'),
    totalCents,
    rawOcrText: requireString(value.rawOcrText, 'rawOcrText'),
    status: requireServerStatus(value.status),
    parserKey: nullableString(value.parserKey, 'parserKey'),
    uploadedBy: nullableString(value.uploadedBy, 'uploadedBy'),
    confirmedBy: nullableString(value.confirmedBy, 'confirmedBy'),
    createdAt: requireInstant(value.createdAt, 'createdAt'),
    updatedAt: requireInstant(value.updatedAt, 'updatedAt'),
    confirmedAt: nullableInstant(value.confirmedAt, 'confirmedAt'),
    lines: value.lines.map(parseLine),
  };
}

export interface ReceiptSummaryDto {
  id: string;
  storeId: string | null;
  storeName: string | null;
  purchasedAt: string | null;
  totalCents: number | null;
  status: ReceiptServerStatus;
  parserKey: string | null;
  createdAt: string;
  updatedAt: string;
  confirmedAt: string | null;
}

function parseSummary(value: unknown): ReceiptSummaryDto {
  if (!isRecord(value)) {
    throw new Error('Resumen de ticket inválido');
  }
  const totalCents = nullableMoneyCents(value.total, 'total');
  return {
    id: requireString(value.id, 'id'),
    storeId: nullableString(value.storeId, 'storeId'),
    storeName: nullableString(value.storeName, 'storeName'),
    purchasedAt: nullableDate(value.purchasedAt, 'purchasedAt'),
    totalCents,
    status: requireServerStatus(value.status),
    parserKey: nullableString(value.parserKey, 'parserKey'),
    createdAt: requireInstant(value.createdAt, 'createdAt'),
    updatedAt: requireInstant(value.updatedAt, 'updatedAt'),
    confirmedAt: nullableInstant(value.confirmedAt, 'confirmedAt'),
  };
}

export interface ReceiptPageDto {
  content: ReceiptSummaryDto[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export function parseReceiptPage(value: unknown): ReceiptPageDto {
  if (!isRecord(value) || !Array.isArray(value.content)) {
    throw new Error('Listado de tickets inválido');
  }
  const content = value.content.map(parseSummary);
  const numberOr = (candidate: unknown, fallback: number): number =>
    typeof candidate === 'number' && Number.isFinite(candidate) ? candidate : fallback;
  return {
    content,
    page: numberOr(value.page, 0),
    size: numberOr(value.size, content.length),
    totalElements: numberOr(value.totalElements, content.length),
    totalPages: numberOr(value.totalPages, content.length === 0 ? 0 : 1),
  };
}

export interface CreateReceiptPayload {
  id: string;
  rawText: string;
}

export interface UpdateReceiptLinePayload {
  id: string;
  rawText: string | null;
  parsedName: string;
  quantity: string;
  unit: Unit;
  unitPrice: string | null;
  totalPrice: string;
  matchedProductId: string | null;
}

export interface UpdateReceiptPayload {
  storeId?: string;
  storeName?: string;
  purchasedAt?: string;
  total?: string;
  lines: UpdateReceiptLinePayload[];
}

/**
 * Construye el cuerpo de PUT /receipts/{id} desde el borrador local. Devuelve
 * null si algún dato no cumple el contrato del backend (así el borrador sigue
 * solo en SQLite y se reintentará cuando se corrija).
 */
export function buildUpdatePayload(
  receipt: Receipt,
  lines: readonly ReceiptLine[],
): UpdateReceiptPayload | null {
  const linePayloads: UpdateReceiptLinePayload[] = [];
  for (const line of lines) {
    const parsedName = line.parsedName.trim();
    if (
      line.id.trim().length === 0 ||
      parsedName.length === 0 ||
      parsedName.length > 200 ||
      !isValidQuantityMilli(line.quantityMilli) ||
      !isUnit(line.unit) ||
      line.totalPriceCents <= 0 ||
      line.totalPriceCents > MAX_MONEY_CENTS ||
      (line.unitPriceCents !== null &&
        (line.unitPriceCents < 0 || line.unitPriceCents > MAX_MONEY_CENTS))
    ) {
      return null;
    }
    linePayloads.push({
      id: line.id,
      rawText: line.rawText,
      parsedName,
      quantity: formatMilliToQuantity(line.quantityMilli),
      unit: line.unit,
      unitPrice: line.unitPriceCents === null ? null : centsToPlainDecimal(line.unitPriceCents),
      totalPrice: centsToPlainDecimal(line.totalPriceCents),
      matchedProductId: line.matchedProductId,
    });
  }

  const payload: UpdateReceiptPayload = { lines: linePayloads };
  if (receipt.storeId !== null && receipt.storeId.trim().length > 0) {
    payload.storeId = receipt.storeId.trim();
  } else if (receipt.storeName !== null && receipt.storeName.trim().length > 0) {
    const storeName = receipt.storeName.trim();
    if (storeName.length > 120) {
      return null;
    }
    payload.storeName = storeName;
  }
  if (receipt.purchasedAt !== null && receipt.purchasedAt.trim().length > 0) {
    const purchasedAt = receipt.purchasedAt.trim();
    if (!isValidIsoCalendarDate(purchasedAt)) {
      return null;
    }
    payload.purchasedAt = purchasedAt;
  }
  if (receipt.totalCents !== null) {
    if (receipt.totalCents <= 0 || receipt.totalCents > MAX_MONEY_CENTS) {
      return null;
    }
    payload.total = centsToPlainDecimal(receipt.totalCents);
  }
  return payload;
}

export interface ConfirmReceiptNewProductPayload {
  id: string;
  catalogFoodId: string | null;
  name: string;
  barcode: string | null;
  foodGroup: string | null;
  defaultUnit: Unit;
  isPriority: boolean;
  minQuantity: string | null;
}

export interface ConfirmReceiptProductPayload {
  productId?: string;
  newProduct?: ConfirmReceiptNewProductPayload;
}

export interface ConfirmReceiptLotPayload {
  id: string;
  location: Location;
  state: 'SEALED';
  purchasedOn: string;
  printedExpiry: string | null;
  expiresOn: string | null;
  expirySource: ExpirySource | null;
  quantity: string;
  unit: Unit;
  movementId: string;
}

export interface ConfirmReceiptLinePayload {
  id: string;
  rawText: string | null;
  parsedName: string;
  quantity: string;
  unit: Unit;
  unitPrice: string | null;
  totalPrice: string;
  product: ConfirmReceiptProductPayload;
  lot: ConfirmReceiptLotPayload;
}

export interface ConfirmReceiptPayload {
  storeId?: string;
  storeName?: string;
  purchasedAt: string;
  total: string;
  lines: ConfirmReceiptLinePayload[];
}

/** Construye el POST /receipts/{id}/confirm desde el ticket ya confirmado en local. */
export function buildConfirmPayload(
  receipt: Receipt,
  lines: readonly ReceiptLine[],
): ConfirmReceiptPayload | null {
  const storeId = receipt.storeId?.trim() ?? '';
  const storeName = receipt.storeName?.trim() ?? '';
  if (storeId.length === 0 && storeName.length === 0) {
    return null;
  }
  if (storeName.length > 120 || receipt.purchasedAt === null) {
    return null;
  }
  const purchasedAt = receipt.purchasedAt.trim();
  if (!isValidIsoCalendarDate(purchasedAt)) {
    return null;
  }
  if (
    receipt.totalCents === null ||
    receipt.totalCents <= 0 ||
    receipt.totalCents > MAX_MONEY_CENTS ||
    lines.length === 0
  ) {
    return null;
  }

  const payloadLines: ConfirmReceiptLinePayload[] = [];
  for (const line of lines.slice().sort((left, right) => left.lineNo - right.lineNo)) {
    const parsedName = line.parsedName.trim();
    if (
      line.id.trim().length === 0 ||
      parsedName.length === 0 ||
      parsedName.length > 200 ||
      !isValidQuantityMilli(line.quantityMilli) ||
      !isUnit(line.unit) ||
      line.totalPriceCents <= 0 ||
      line.totalPriceCents > MAX_MONEY_CENTS ||
      (line.unitPriceCents !== null &&
        (line.unitPriceCents < 0 || line.unitPriceCents > MAX_MONEY_CENTS)) ||
      line.lotId === null ||
      line.movementId === null ||
      line.lotQuantityMilli === null ||
      !isValidQuantityMilli(line.lotQuantityMilli) ||
      line.lotUnit === null ||
      !isUnit(line.lotUnit) ||
      line.expiresOn === null ||
      line.expirySource === null ||
      !isValidIsoCalendarDate(line.expiresOn) ||
      (line.printedExpiry !== null && !isValidIsoCalendarDate(line.printedExpiry))
    ) {
      return null;
    }

    let product: ConfirmReceiptProductPayload;
    if (line.matchedProductId !== null) {
      if (line.newProductId !== null) {
        return null;
      }
      product = { productId: line.matchedProductId };
    } else if (line.newProductId !== null) {
      if (parsedName.length > 120) {
        return null;
      }
      product = {
        newProduct: {
          id: line.newProductId,
          catalogFoodId: line.newProductCatalogFoodId,
          name: parsedName,
          barcode: null,
          foodGroup: line.newProductFoodGroup,
          defaultUnit: line.unit,
          isPriority: false,
          minQuantity: null,
        },
      };
    } else {
      return null;
    }

    payloadLines.push({
      id: line.id,
      rawText: line.rawText,
      parsedName,
      quantity: formatMilliToQuantity(line.quantityMilli),
      unit: line.unit,
      unitPrice: line.unitPriceCents === null ? null : centsToPlainDecimal(line.unitPriceCents),
      totalPrice: centsToPlainDecimal(line.totalPriceCents),
      product,
      lot: {
        id: line.lotId,
        location: line.location,
        state: 'SEALED',
        purchasedOn: purchasedAt,
        printedExpiry: line.printedExpiry,
        expiresOn: line.expiresOn,
        expirySource: line.expirySource,
        quantity: formatMilliToQuantity(line.lotQuantityMilli),
        unit: line.lotUnit,
        movementId: line.movementId,
      },
    });
  }

  const payload: ConfirmReceiptPayload = {
    purchasedAt,
    total: centsToPlainDecimal(receipt.totalCents),
    lines: payloadLines,
  };
  if (storeId.length > 0) {
    payload.storeId = storeId;
  } else {
    payload.storeName = storeName;
  }
  return payload;
}

export function isReceiptStoreDto(value: unknown): value is ReceiptStoreDto {
  try {
    parseStore(value);
    return true;
  } catch {
    return false;
  }
}

export function isReceiptLineDto(value: unknown): value is ReceiptLineDto {
  try {
    parseLine(value);
    return true;
  } catch {
    return false;
  }
}

export type { Store };
