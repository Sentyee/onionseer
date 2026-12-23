import type { ApiClient } from '@/src/core/network/apiClient';
import {
  parseBarcodeLookupResponse,
  type BarcodeProductLookup,
} from '@/src/features/scanner/domain/barcode';

export interface BarcodeApi {
  lookup(code: string): Promise<BarcodeProductLookup>;
}

export function createBarcodeApi(client: ApiClient): BarcodeApi {
  return {
    async lookup(code) {
      const body = await client.request<unknown>(`/barcodes/${encodeURIComponent(code)}`, {
        statusCodes: {
          400: 'validation',
          404: 'barcode_not_found',
          503: 'barcode_provider_unavailable',
        },
      });
      return parseBarcodeLookupResponse(body);
    },
  };
}
