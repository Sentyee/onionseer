import type { ApiClient } from '@/src/core/network/apiClient';
import { createReceiptApi } from '@/src/features/receipts/data/receiptsApi';

const HOUSEHOLD = '11111111-1111-4111-8111-111111111111';
const RECEIPT = '22222222-2222-4222-8222-222222222222';
const NOW = '2026-12-03T10:00:00.000Z';

const DETAIL = {
  id: RECEIPT,
  storeId: null,
  storeName: 'Carrefour',
  purchasedAt: '2026-12-02',
  total: 8.93,
  rawOcrText: 'ticket',
  status: 'PENDING_REVIEW',
  parserKey: 'CARREFOUR',
  uploadedBy: 'u1',
  confirmedBy: null,
  createdAt: NOW,
  updatedAt: NOW,
  confirmedAt: null,
  lines: [],
};

function stubClient(request: jest.Mock): ApiClient {
  return { request } as unknown as ApiClient;
}

describe('API de tickets', () => {
  it('envía texto al crear el borrador y mapea conflictos', async () => {
    const request = jest.fn(async () => DETAIL);
    const api = createReceiptApi(stubClient(request));

    const created = await api.createReceipt(HOUSEHOLD, { id: RECEIPT, rawText: 'ticket' });

    expect(created.id).toBe(RECEIPT);
    expect(request).toHaveBeenCalledWith(`/households/${HOUSEHOLD}/receipts`, {
      method: 'POST',
      body: { id: RECEIPT, rawText: 'ticket' },
      statusCodes: { 400: 'validation', 409: 'receipt_text_mismatch' },
    });
  });

  it('lista tickets paginados y tiendas', async () => {
    const request = jest.fn(async (path: string) => {
      if (path.includes('/stores')) {
        return [{ id: 's1', name: 'Carrefour', createdAt: NOW }];
      }
      return {
        content: [
          {
            id: RECEIPT,
            storeId: null,
            storeName: 'Carrefour',
            purchasedAt: '2026-12-02',
            total: 8.93,
            status: 'PENDING_REVIEW',
            parserKey: 'CARREFOUR',
            createdAt: NOW,
            updatedAt: NOW,
            confirmedAt: null,
          },
        ],
        page: 0,
        size: 100,
        totalElements: 1,
        totalPages: 1,
      };
    });
    const api = createReceiptApi(stubClient(request));

    const page = await api.listReceipts(HOUSEHOLD, { status: 'PENDING_REVIEW', page: 2, size: 20 });
    expect(page.content[0].totalCents).toBe(893);
    expect(request).toHaveBeenCalledWith(
      `/households/${HOUSEHOLD}/receipts?page=2&size=20&status=PENDING_REVIEW`,
    );

    const stores = await api.listStores(HOUSEHOLD);
    expect(stores[0]).toMatchObject({ id: 's1', name: 'Carrefour' });
    expect(request).toHaveBeenLastCalledWith(`/households/${HOUSEHOLD}/stores`);
  });

  it('consulta detalle, actualiza, confirma y borra con los métodos y errores correctos', async () => {
    const request = jest.fn(async () => DETAIL);
    const api = createReceiptApi(stubClient(request));
    const updatePayload = {
      storeName: 'Carrefour',
      purchasedAt: '2026-12-02',
      total: '8.93',
      lines: [],
    };

    await api.getReceipt(HOUSEHOLD, RECEIPT);
    expect(request).toHaveBeenLastCalledWith(`/households/${HOUSEHOLD}/receipts/${RECEIPT}`, {
      statusCodes: { 404: 'not_found' },
    });

    await api.updateReceipt(HOUSEHOLD, RECEIPT, updatePayload);
    expect(request).toHaveBeenLastCalledWith(`/households/${HOUSEHOLD}/receipts/${RECEIPT}`, {
      method: 'PUT',
      body: updatePayload,
      statusCodes: { 400: 'validation', 404: 'not_found', 409: 'receipt_immutable' },
    });

    await api.confirmReceipt(HOUSEHOLD, RECEIPT, {
      storeId: 's1',
      purchasedAt: '2026-12-02',
      total: '8.93',
      lines: [],
    });
    expect(request).toHaveBeenLastCalledWith(
      `/households/${HOUSEHOLD}/receipts/${RECEIPT}/confirm`,
      {
        method: 'POST',
        body: { storeId: 's1', purchasedAt: '2026-12-02', total: '8.93', lines: [] },
        statusCodes: { 400: 'validation', 404: 'not_found', 409: 'receipt_immutable' },
      },
    );

    const deleteRequest = jest.fn(async () => null);
    const deleteApi = createReceiptApi(stubClient(deleteRequest));
    await deleteApi.deleteReceipt(HOUSEHOLD, RECEIPT);
    expect(deleteRequest).toHaveBeenCalledWith(`/households/${HOUSEHOLD}/receipts/${RECEIPT}`, {
      method: 'DELETE',
      statusCodes: { 404: 'not_found' },
    });
  });
});
