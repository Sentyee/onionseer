import { isFoodGroup } from '@/src/features/catalog/domain/catalog';
import {
  MAX_QUANTITY_MILLI,
  formatMilliToQuantity,
} from '@/src/features/inventory/domain/quantity';
import {
  EXPIRY_SOURCES,
  MOVEMENT_TYPES,
  isItemKind,
  isItemState,
  isLocation,
  isUnit,
  type ExpirySource,
  type MovementType,
} from '@/src/features/inventory/domain/types';
import { isShoppingSource, isShoppingStatus } from '@/src/features/shopping/domain/types';
import {
  isSyncEntity,
  isSyncOperation,
  type PendingSyncChange,
  type PullChange,
  type PullResponse,
  type PushChangeRequest,
  type PushResult,
  type RemoteItem,
  type RemoteMovement,
  type RemoteProduct,
  type RemoteShoppingItem,
  type SyncOperation,
} from './syncTypes';

const SIGNED_DECIMAL_PATTERN = /^-?\d+(?:\.\d+)?$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Convierte un texto decimal (con signo, cero permitido) a milésimas sin pasar
 * por coma flotante. Lanza si el formato o los límites no son válidos.
 */
export function parseSignedDecimalToMilli(raw: string): number {
  const trimmed = raw.trim();
  if (!SIGNED_DECIMAL_PATTERN.test(trimmed)) {
    throw new Error(`Decimal inválido: ${raw}`);
  }
  const negative = trimmed.startsWith('-');
  const unsigned = negative ? trimmed.slice(1) : trimmed;
  const [integerPart, fractionPart = ''] = unsigned.split('.');
  if (fractionPart.length > 3) {
    throw new Error(`Demasiados decimales: ${raw}`);
  }
  const significantInteger = integerPart.replace(/^0+(?=\d)/, '');
  if (significantInteger.length > 9) {
    throw new Error(`Entero demasiado grande: ${raw}`);
  }
  const milli = Number(significantInteger) * 1000 + Number(fractionPart.padEnd(3, '0').slice(0, 3));
  if (!Number.isSafeInteger(milli) || milli > MAX_QUANTITY_MILLI) {
    throw new Error(`Cantidad fuera de rango: ${raw}`);
  }
  if (milli === 0) {
    return 0;
  }
  return negative ? -milli : milli;
}

function numberToPlainDecimalString(value: number): string {
  if (!Number.isFinite(value)) {
    throw new Error('Número no finito en respuesta de sync');
  }
  const text = String(value);
  if (!/[eE]/.test(text)) {
    return text;
  }
  // Valores del backend con <= 3 decimales no deberían usar notación científica,
  // pero si llega lo convertimos a texto decimal exacto.
  return value.toFixed(3);
}

/** Convierte un decimal de la API (número o string, con signo/null) a milésimas. */
export function decimalToMilli(value: unknown): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'number') {
    return parseSignedDecimalToMilli(numberToPlainDecimalString(value));
  }
  if (typeof value === 'string') {
    return parseSignedDecimalToMilli(value);
  }
  throw new Error('Decimal inválido en respuesta de sync');
}

/** Convierte milésimas a texto decimal exacto para el push (BigDecimal en Jackson). */
export function milliToDecimalString(milli: number): string {
  return formatMilliToQuantity(milli);
}

function nullableMilliToDecimal(milli: number | null): string | null {
  return milli === null ? null : milliToDecimalString(milli);
}

/** Construye el cambio que viaja en POST /sync/push a partir de la fila local. */
export function toPushChange(change: PendingSyncChange): PushChangeRequest {
  if (change.operation === 'DELETE') {
    return { entity: change.entity, id: change.id, operation: 'DELETE', payload: null };
  }

  if (change.entity === 'product') {
    const product = change.product;
    return {
      entity: 'product',
      id: change.id,
      operation: 'UPSERT',
      payload: {
        catalogFoodId: product.catalogFoodId,
        name: product.name,
        barcode: product.barcode,
        foodGroup: product.foodGroup,
        defaultUnit: product.defaultUnit,
        isPriority: product.isPriority,
        minQuantity: nullableMilliToDecimal(product.minQuantityMilli),
      },
    };
  }

  if (change.entity === 'inventory_item') {
    const item = change.item;
    return {
      entity: 'inventory_item',
      id: change.id,
      operation: 'UPSERT',
      payload: {
        productId: item.productId,
        kind: item.kind,
        quantity: milliToDecimalString(item.quantityMilli),
        unit: item.unit,
        location: item.location,
        state: item.state,
        purchasedOn: item.purchasedOn,
        printedExpiry: item.printedExpiry,
        expiresOn: item.expiresOn,
        expirySource: item.expirySource,
        openedAt: item.openedAt,
        thawedAt: item.thawedAt,
        recipeRef: item.recipeRef,
        portions: item.portions,
      },
    };
  }

  if (change.entity === 'inventory_movement') {
    const movement = change.movement;
    return {
      entity: 'inventory_movement',
      id: change.id,
      operation: 'UPSERT',
      payload: {
        itemId: movement.itemId,
        type: movement.type,
        quantityDelta: nullableMilliToDecimal(movement.quantityDeltaMilli),
        fromLocation: movement.fromLocation,
        toLocation: movement.toLocation,
        reason: movement.reason,
      },
    };
  }

  const shopping = change.shoppingItem;
  return {
    entity: 'shopping_item',
    id: change.id,
    operation: 'UPSERT',
    payload: {
      productId: shopping.productId,
      name: shopping.name,
      quantity: milliToDecimalString(shopping.quantityMilli),
      unit: shopping.unit,
      source: shopping.source,
      status: shopping.status,
    },
  };
}

function readString(payload: Record<string, unknown>, key: string): string {
  const value = payload[key];
  if (typeof value !== 'string') {
    throw new Error(`Respuesta de sync inválida: ${key}`);
  }
  return value;
}

function readNullableString(payload: Record<string, unknown>, key: string): string | null {
  const value = payload[key];
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value !== 'string') {
    throw new Error(`Respuesta de sync inválida: ${key}`);
  }
  return value;
}

function readBoolean(payload: Record<string, unknown>, key: string): boolean {
  const value = payload[key];
  if (typeof value !== 'boolean') {
    throw new Error(`Respuesta de sync inválida: ${key}`);
  }
  return value;
}

function readNullableInteger(payload: Record<string, unknown>, key: string): number | null {
  const value = payload[key];
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new Error(`Respuesta de sync inválida: ${key}`);
  }
  return value;
}

function isExpirySource(value: unknown): value is ExpirySource {
  return typeof value === 'string' && (EXPIRY_SOURCES as readonly string[]).includes(value);
}

function isMovementType(value: unknown): value is MovementType {
  return typeof value === 'string' && (MOVEMENT_TYPES as readonly string[]).includes(value);
}

function parseRemoteProduct(payload: Record<string, unknown>): RemoteProduct {
  const defaultUnit = payload.defaultUnit;
  if (!isUnit(defaultUnit)) {
    throw new Error('Respuesta de sync inválida: defaultUnit');
  }
  const foodGroup = payload.foodGroup;
  if (foodGroup !== null && foodGroup !== undefined && !isFoodGroup(foodGroup)) {
    throw new Error('Respuesta de sync inválida: foodGroup');
  }
  return {
    id: readString(payload, 'id'),
    catalogFoodId: readNullableString(payload, 'catalogFoodId'),
    name: readString(payload, 'name'),
    barcode: readNullableString(payload, 'barcode'),
    foodGroup: (foodGroup ?? null) as RemoteProduct['foodGroup'],
    defaultUnit,
    isPriority: readBoolean(payload, 'isPriority'),
    minQuantityMilli: decimalToMilli(payload.minQuantity),
    createdAt: readString(payload, 'createdAt'),
    updatedAt: readString(payload, 'updatedAt'),
    deletedAt: readNullableString(payload, 'deletedAt'),
  };
}

function parseRemoteItem(payload: Record<string, unknown>): RemoteItem {
  const kind = payload.kind;
  const unit = payload.unit;
  const location = payload.location;
  const state = payload.state;
  const expirySource = payload.expirySource;
  if (!isItemKind(kind)) {
    throw new Error('Respuesta de sync inválida: kind');
  }
  if (!isUnit(unit)) {
    throw new Error('Respuesta de sync inválida: unit');
  }
  if (!isLocation(location)) {
    throw new Error('Respuesta de sync inválida: location');
  }
  if (!isItemState(state)) {
    throw new Error('Respuesta de sync inválida: state');
  }
  if (expirySource !== null && expirySource !== undefined && !isExpirySource(expirySource)) {
    throw new Error('Respuesta de sync inválida: expirySource');
  }
  const quantity = decimalToMilli(payload.quantity);
  if (quantity === null) {
    throw new Error('Respuesta de sync inválida: quantity');
  }
  return {
    id: readString(payload, 'id'),
    productId: readNullableString(payload, 'productId'),
    kind,
    quantityMilli: quantity,
    unit,
    location,
    state,
    purchasedOn: readNullableString(payload, 'purchasedOn'),
    printedExpiry: readNullableString(payload, 'printedExpiry'),
    locationSince: readString(payload, 'locationSince'),
    openedAt: readNullableString(payload, 'openedAt'),
    thawedAt: readNullableString(payload, 'thawedAt'),
    expiresOn: readNullableString(payload, 'expiresOn'),
    expirySource: (expirySource ?? null) as ExpirySource | null,
    recipeRef: readNullableString(payload, 'recipeRef'),
    portions: readNullableInteger(payload, 'portions'),
    createdAt: readString(payload, 'createdAt'),
    updatedAt: readString(payload, 'updatedAt'),
    deletedAt: readNullableString(payload, 'deletedAt'),
  };
}

function parseRemoteMovement(payload: Record<string, unknown>): RemoteMovement {
  const type = payload.type;
  const fromLocation = payload.fromLocation;
  const toLocation = payload.toLocation;
  if (!isMovementType(type)) {
    throw new Error('Respuesta de sync inválida: type');
  }
  if (fromLocation !== null && fromLocation !== undefined && !isLocation(fromLocation)) {
    throw new Error('Respuesta de sync inválida: fromLocation');
  }
  if (toLocation !== null && toLocation !== undefined && !isLocation(toLocation)) {
    throw new Error('Respuesta de sync inválida: toLocation');
  }
  return {
    id: readString(payload, 'id'),
    itemId: readString(payload, 'itemId'),
    userId: readNullableString(payload, 'userId'),
    type,
    quantityDeltaMilli: decimalToMilli(payload.quantityDelta),
    fromLocation: fromLocation ?? null,
    toLocation: toLocation ?? null,
    reason: readNullableString(payload, 'reason'),
    createdAt: readString(payload, 'createdAt'),
  };
}

function parseRemoteShoppingItem(payload: Record<string, unknown>): RemoteShoppingItem {
  const unit = payload.unit;
  const source = payload.source;
  const status = payload.status;
  if (!isUnit(unit)) {
    throw new Error('Respuesta de sync inválida: unit');
  }
  if (!isShoppingSource(source)) {
    throw new Error('Respuesta de sync inválida: source');
  }
  if (!isShoppingStatus(status)) {
    throw new Error('Respuesta de sync inválida: status');
  }
  const quantityMilli = decimalToMilli(payload.quantity);
  if (quantityMilli === null || quantityMilli <= 0) {
    throw new Error('Respuesta de sync inválida: quantity');
  }
  return {
    id: readString(payload, 'id'),
    productId: readNullableString(payload, 'productId'),
    name: readString(payload, 'name'),
    quantityMilli,
    unit,
    source,
    status,
    addedBy: readNullableString(payload, 'addedBy'),
    boughtBy: readNullableString(payload, 'boughtBy'),
    boughtAt: readNullableString(payload, 'boughtAt'),
    createdAt: readString(payload, 'createdAt'),
    updatedAt: readString(payload, 'updatedAt'),
    deletedAt: readNullableString(payload, 'deletedAt'),
  };
}

function parsePullChange(raw: unknown): PullChange {
  if (!isRecord(raw)) {
    throw new Error('Cambio de pull inválido');
  }
  const entity = raw.entity;
  const id = raw.id;
  const operation = raw.operation;
  const payload = raw.payload;
  if (!isSyncEntity(entity) || typeof id !== 'string' || !isSyncOperation(operation)) {
    throw new Error('Cambio de pull inválido');
  }
  if (!isRecord(payload)) {
    throw new Error('Payload de pull inválido');
  }
  if (entity === 'product') {
    return { entity, id, operation, product: parseRemoteProduct(payload) };
  }
  if (entity === 'inventory_item') {
    return { entity, id, operation, item: parseRemoteItem(payload) };
  }
  if (entity === 'inventory_movement') {
    return { entity, id, operation, movement: parseRemoteMovement(payload) };
  }
  return { entity, id, operation, shoppingItem: parseRemoteShoppingItem(payload) };
}

export function parsePullResponse(body: unknown): PullResponse {
  if (!isRecord(body) || !Array.isArray(body.changes)) {
    throw new Error('Respuesta de pull inválida');
  }
  const nextCursorValue = body.nextCursor;
  if (
    nextCursorValue !== null &&
    nextCursorValue !== undefined &&
    typeof nextCursorValue !== 'string'
  ) {
    throw new Error('Respuesta de pull inválida: nextCursor');
  }
  return {
    changes: body.changes.map(parsePullChange),
    nextCursor: typeof nextCursorValue === 'string' ? nextCursorValue : null,
  };
}

function parsePushResult(raw: unknown): PushResult {
  if (!isRecord(raw)) {
    throw new Error('Resultado de push inválido');
  }
  const entity = raw.entity;
  const id = raw.id;
  const status = raw.status;
  const reason = raw.reason;
  if (
    !isSyncEntity(entity) ||
    typeof id !== 'string' ||
    (status !== 'APPLIED' && status !== 'REJECTED')
  ) {
    throw new Error('Resultado de push inválido');
  }
  if (reason !== null && reason !== undefined && typeof reason !== 'string') {
    throw new Error('Resultado de push inválido: reason');
  }
  return { entity, id, status, reason: typeof reason === 'string' ? reason : null };
}

export function parsePushResponse(body: unknown): PushResult[] {
  if (!isRecord(body) || !Array.isArray(body.results)) {
    throw new Error('Respuesta de push inválida');
  }
  return body.results.map(parsePushResult);
}

export function parseOperation(value: unknown): SyncOperation {
  if (!isSyncOperation(value)) {
    throw new Error('Operación de sync inválida');
  }
  return value;
}
