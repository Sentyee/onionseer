import { isFoodGroup, type FoodGroup } from '@/src/features/catalog/domain/catalog';
import { ApiError } from '@/src/core/network/apiError';
import { isUnit, type Product, type Unit } from '@/src/features/inventory/domain/types';

/** Códigos que aceptamos escanear: los habituales en alimentación (EAN/UPC). */
export const SCANNER_BARCODE_TYPES = ['ean13', 'ean8', 'upc_a', 'upc_e'] as const;

/** Mismo formato que valida el backend: 8–14 dígitos, sin espacios exteriores. */
export const BARCODE_DIGITS_PATTERN = /^\d{8,14}$/;

export function normalizeScannedBarcode(raw: string): string {
  return raw.trim();
}

export function isValidScannedBarcode(value: string): boolean {
  return BARCODE_DIGITS_PATTERN.test(value);
}

export interface BarcodeProductLookup {
  barcode: string;
  name: string;
  brand: string | null;
  defaultUnit: Unit;
  foodGroup: FoodGroup | null;
  catalogFoodId: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

/** Valida la respuesta de `GET /barcodes/{code}` y la normaliza al dominio local. */
export function parseBarcodeLookupResponse(value: unknown): BarcodeProductLookup {
  if (!isRecord(value)) {
    throw new Error('Respuesta de código de barras inválida');
  }
  const { barcode, name, brand, defaultUnit, foodGroup, catalogFoodId } = value;
  if (
    typeof barcode !== 'string' ||
    barcode.trim().length === 0 ||
    typeof name !== 'string' ||
    name.trim().length === 0 ||
    !isNullableString(brand) ||
    !isUnit(defaultUnit) ||
    (foodGroup !== null && foodGroup !== undefined && !isFoodGroup(foodGroup)) ||
    (catalogFoodId !== null &&
      catalogFoodId !== undefined &&
      (typeof catalogFoodId !== 'string' || catalogFoodId.trim().length === 0))
  ) {
    throw new Error('Respuesta de código de barras inválida');
  }
  return {
    barcode: barcode.trim(),
    name: name.trim(),
    brand,
    defaultUnit,
    foodGroup: foodGroup ?? null,
    catalogFoodId: catalogFoodId ?? null,
  };
}

/** Busca primero en SQLite entre los productos activos del hogar. */
export function findActiveProductByBarcode(
  products: readonly Product[],
  barcode: string,
): Product | null {
  const normalized = normalizeScannedBarcode(barcode);
  return (
    products.find(
      (product) => product.deletedAt === null && product.barcode?.trim() === normalized,
    ) ?? null
  );
}

export type LocalScanResolution =
  | { kind: 'invalid'; raw: string }
  | { kind: 'local'; barcode: string; product: Product }
  | { kind: 'lookup'; barcode: string };

/**
 * Decide sin red: si el código no es válido no se consulta nada; si ya existe
 * un producto activo del hogar se reutiliza; si no, hay que consultar al backend.
 */
export function resolveScannedBarcode(
  raw: string,
  products: readonly Product[],
): LocalScanResolution {
  const barcode = normalizeScannedBarcode(raw);
  if (!isValidScannedBarcode(barcode)) {
    return { kind: 'invalid', raw };
  }
  const localProduct = findActiveProductByBarcode(products, barcode);
  if (localProduct) {
    return { kind: 'local', barcode, product: localProduct };
  }
  return { kind: 'lookup', barcode };
}

export type ScannerFallbackReason = 'not_found' | 'offline' | 'unavailable';

export type RemoteBarcodeResult =
  | { kind: 'found'; barcode: string; product: BarcodeProductLookup }
  | { kind: 'manual'; barcode: string; reason: ScannerFallbackReason };

export interface RemoteBarcodeLookupOptions {
  online: boolean;
  lookupRemote: (code: string) => Promise<BarcodeProductLookup>;
}

/**
 * Consulta a Open Food Facts a través del backend. Solo rellena el formulario:
 * cualquier fallo degrada a alta manual con el código precargado y un motivo claro.
 */
export async function lookupRemoteBarcode(
  barcode: string,
  options: RemoteBarcodeLookupOptions,
): Promise<RemoteBarcodeResult> {
  if (!options.online) {
    return { kind: 'manual', barcode, reason: 'offline' };
  }
  try {
    const product = await options.lookupRemote(barcode);
    return { kind: 'found', barcode: product.barcode, product };
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.code === 'barcode_not_found' || error.status === 404) {
        return { kind: 'manual', barcode, reason: 'not_found' };
      }
      if (error.code === 'network') {
        return { kind: 'manual', barcode, reason: 'offline' };
      }
    }
    return { kind: 'manual', barcode, reason: 'unavailable' };
  }
}
