import type { ApiClient } from '@/src/core/network/apiClient';
import { ApiError } from '@/src/core/network/apiError';
import { createBarcodeApi } from '@/src/features/scanner/data/barcodeApi';

function stubClient(request: jest.Mock): ApiClient {
  return { request } as unknown as ApiClient;
}

const RESPONSE = {
  barcode: '3017620422003',
  name: 'Nutella',
  brand: 'Ferrero',
  defaultUnit: 'G',
  foodGroup: 'GRASA',
  catalogFoodId: '00000000-0000-4000-8000-000000000001',
};

describe('API de búsqueda por código de barras', () => {
  it('llama a GET /barcodes/{code} con el código codificado y traduce sus errores', async () => {
    const request = jest.fn(async () => RESPONSE);
    const api = createBarcodeApi(stubClient(request));

    await expect(api.lookup('3017620422003')).resolves.toEqual(RESPONSE);
    expect(request).toHaveBeenCalledWith('/barcodes/3017620422003', {
      statusCodes: {
        400: 'validation',
        404: 'barcode_not_found',
        503: 'barcode_provider_unavailable',
      },
    });
  });

  it('codifica caracteres especiales en la ruta', async () => {
    const request = jest.fn(async () => RESPONSE);
    const api = createBarcodeApi(stubClient(request));

    await api.lookup('12/34');

    expect(request).toHaveBeenCalledWith('/barcodes/12%2F34', expect.any(Object));
  });

  it('rechaza respuestas mal formadas', async () => {
    const request = jest.fn(async () => ({ ...RESPONSE, defaultUnit: 'CUP' }));
    const api = createBarcodeApi(stubClient(request));

    await expect(api.lookup('3017620422003')).rejects.toThrow();
  });

  it('propaga el ApiError específico para que el flujo decida el fallback', async () => {
    const request = jest.fn(async () => {
      throw new ApiError({ status: 503, code: 'barcode_provider_unavailable' });
    });
    const api = createBarcodeApi(stubClient(request));

    await expect(api.lookup('3017620422003')).rejects.toMatchObject({
      status: 503,
      code: 'barcode_provider_unavailable',
    });
  });
});
