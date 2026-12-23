import { ApiError } from '@/src/core/network/apiError';
import type { Product } from '@/src/features/inventory/domain/types';
import {
  findActiveProductByBarcode,
  isValidScannedBarcode,
  lookupRemoteBarcode,
  parseBarcodeLookupResponse,
  resolveScannedBarcode,
  type BarcodeProductLookup,
} from '@/src/features/scanner/domain/barcode';

const HOUSEHOLD = '11111111-1111-4111-8111-111111111111';

function product(overrides: Partial<Product> = {}): Product {
  return {
    id: 'p1',
    householdId: HOUSEHOLD,
    catalogFoodId: null,
    name: 'Leche',
    barcode: '3017620422003',
    foodGroup: null,
    defaultUnit: 'L',
    isPriority: false,
    minQuantityMilli: null,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-01-01T10:00:00.000Z',
    deletedAt: null,
    syncStatus: 'SYNCED',
    localRevision: 0,
    rejectedReason: null,
    everSynced: true,
    ...overrides,
  };
}

const REMOTE: BarcodeProductLookup = {
  barcode: '3017620422003',
  name: 'Nutella',
  brand: 'Ferrero',
  defaultUnit: 'G',
  foodGroup: 'GRASA',
  catalogFoodId: 'food-grasa',
};

describe('dominio del escáner: códigos y respuesta del backend', () => {
  it('valida 8–14 dígitos y recorta espacios exteriores', () => {
    expect(isValidScannedBarcode(' 3017620422003 ')).toBe(false);
    expect(isValidScannedBarcode('3017620422003')).toBe(true);
    expect(isValidScannedBarcode('12345678')).toBe(true);
    expect(isValidScannedBarcode('12345678901234')).toBe(true);
    expect(isValidScannedBarcode('1234567')).toBe(false);
    expect(isValidScannedBarcode('123456789012345')).toBe(false);
    expect(isValidScannedBarcode('30176204ABCD3')).toBe(false);
    expect(isValidScannedBarcode('')).toBe(false);
  });

  it('parsea una respuesta válida y rechaza campos incoherentes', () => {
    expect(parseBarcodeLookupResponse(REMOTE)).toEqual(REMOTE);
    expect(
      parseBarcodeLookupResponse({
        barcode: ' 8410000000000 ',
        name: '  Conserva  ',
        brand: null,
        defaultUnit: 'G',
        foodGroup: null,
        catalogFoodId: null,
      }),
    ).toEqual({
      barcode: '8410000000000',
      name: 'Conserva',
      brand: null,
      defaultUnit: 'G',
      foodGroup: null,
      catalogFoodId: null,
    });
    expect(() => parseBarcodeLookupResponse(null)).toThrow();
    expect(() => parseBarcodeLookupResponse({ ...REMOTE, barcode: ' ' })).toThrow();
    expect(() => parseBarcodeLookupResponse({ ...REMOTE, name: '' })).toThrow();
    expect(() => parseBarcodeLookupResponse({ ...REMOTE, defaultUnit: 'CUP' })).toThrow();
    expect(() => parseBarcodeLookupResponse({ ...REMOTE, foodGroup: 'DULCES' })).toThrow();
    expect(() => parseBarcodeLookupResponse({ ...REMOTE, catalogFoodId: ' ' })).toThrow();
    expect(() => parseBarcodeLookupResponse({ ...REMOTE, brand: 3 })).toThrow();
  });
});

describe('dominio del escáner: búsqueda local primero', () => {
  it('reutiliza el producto activo del hogar por código, aunque haya espacios', () => {
    const active = product({ barcode: ' 3017620422003 ' });
    const deleted = product({ id: 'p2', deletedAt: '2026-02-01T00:00:00.000Z' });

    expect(findActiveProductByBarcode([deleted, active], '3017620422003')).toBe(active);
    expect(findActiveProductByBarcode([deleted], '3017620422003')).toBeNull();

    const result = resolveScannedBarcode(' 3017620422003 ', [active]);
    expect(result).toEqual({ kind: 'local', barcode: '3017620422003', product: active });
  });

  it('devuelve lookup cuando no hay coincidencia local y descarta códigos inválidos', () => {
    expect(resolveScannedBarcode('3017620422003', [])).toEqual({
      kind: 'lookup',
      barcode: '3017620422003',
    });
    expect(resolveScannedBarcode(' 12AB ', [product()])).toEqual({
      kind: 'invalid',
      raw: ' 12AB ',
    });
  });
});

describe('dominio del escáner: consulta al backend y degradación manual', () => {
  it('devuelve el producto cuando el backend lo encuentra', async () => {
    const lookupRemote = jest.fn(async () => REMOTE);
    await expect(
      lookupRemoteBarcode('3017620422003', { online: true, lookupRemote }),
    ).resolves.toEqual({
      kind: 'found',
      barcode: '3017620422003',
      product: REMOTE,
    });
    expect(lookupRemote).toHaveBeenCalledWith('3017620422003');
  });

  it('sin conexión no llama al backend y pide alta manual offline', async () => {
    const lookupRemote = jest.fn();
    await expect(
      lookupRemoteBarcode('3017620422003', { online: false, lookupRemote }),
    ).resolves.toEqual({
      kind: 'manual',
      barcode: '3017620422003',
      reason: 'offline',
    });
    expect(lookupRemote).not.toHaveBeenCalled();
  });

  it('traduce 404 a no encontrado y errores de red/proveedor a su motivo', async () => {
    const notFound = jest.fn(async () => {
      throw new ApiError({ status: 404, code: 'barcode_not_found' });
    });
    await expect(
      lookupRemoteBarcode('3017620422003', { online: true, lookupRemote: notFound }),
    ).resolves.toEqual({ kind: 'manual', barcode: '3017620422003', reason: 'not_found' });

    const offline = jest.fn(async () => {
      throw new ApiError({ status: null, code: 'network' });
    });
    await expect(
      lookupRemoteBarcode('3017620422003', { online: true, lookupRemote: offline }),
    ).resolves.toEqual({ kind: 'manual', barcode: '3017620422003', reason: 'offline' });

    const unavailable = jest.fn(async () => {
      throw new ApiError({ status: 503, code: 'barcode_provider_unavailable' });
    });
    await expect(
      lookupRemoteBarcode('3017620422003', { online: true, lookupRemote: unavailable }),
    ).resolves.toEqual({ kind: 'manual', barcode: '3017620422003', reason: 'unavailable' });

    const timeout = jest.fn(async () => {
      throw new ApiError({ status: null, code: 'timeout' });
    });
    await expect(
      lookupRemoteBarcode('3017620422003', { online: true, lookupRemote: timeout }),
    ).resolves.toEqual({ kind: 'manual', barcode: '3017620422003', reason: 'unavailable' });

    const generic = jest.fn(async () => {
      throw new Error('boom');
    });
    await expect(
      lookupRemoteBarcode('3017620422003', { online: true, lookupRemote: generic }),
    ).resolves.toEqual({ kind: 'manual', barcode: '3017620422003', reason: 'unavailable' });
  });
});
