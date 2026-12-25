import type { ApiClient } from '@/src/core/network/apiClient';
import {
  parseReceiptDetail,
  parseReceiptPage,
  parseStoresResponse,
  type ConfirmReceiptPayload,
  type CreateReceiptPayload,
  type ReceiptDetailDto,
  type ReceiptPageDto,
  type ReceiptStoreDto,
  type UpdateReceiptPayload,
} from '../domain/receiptApi';

export interface ReceiptListParams {
  status?: 'PENDING_REVIEW' | 'CONFIRMED';
  page?: number;
  size?: number;
}

export interface ReceiptApi {
  createReceipt(householdId: string, payload: CreateReceiptPayload): Promise<ReceiptDetailDto>;
  listReceipts(householdId: string, params?: ReceiptListParams): Promise<ReceiptPageDto>;
  getReceipt(householdId: string, receiptId: string): Promise<ReceiptDetailDto>;
  updateReceipt(
    householdId: string,
    receiptId: string,
    payload: UpdateReceiptPayload,
  ): Promise<ReceiptDetailDto>;
  confirmReceipt(
    householdId: string,
    receiptId: string,
    payload: ConfirmReceiptPayload,
  ): Promise<ReceiptDetailDto>;
  deleteReceipt(householdId: string, receiptId: string): Promise<void>;
  listStores(householdId: string): Promise<ReceiptStoreDto[]>;
}

function householdBase(householdId: string): string {
  return `/households/${encodeURIComponent(householdId)}`;
}

export function createReceiptApi(client: ApiClient): ReceiptApi {
  return {
    async createReceipt(householdId, payload) {
      const body = await client.request<unknown>(`${householdBase(householdId)}/receipts`, {
        method: 'POST',
        body: payload,
        statusCodes: { 400: 'validation', 409: 'receipt_text_mismatch' },
      });
      return parseReceiptDetail(body);
    },

    async listReceipts(householdId, params = {}) {
      const page = params.page ?? 0;
      const size = params.size ?? 100;
      const statusQuery =
        params.status !== undefined ? `&status=${encodeURIComponent(params.status)}` : '';
      const body = await client.request<unknown>(
        `${householdBase(householdId)}/receipts?page=${page}&size=${size}${statusQuery}`,
      );
      return parseReceiptPage(body);
    },

    async getReceipt(householdId, receiptId) {
      const body = await client.request<unknown>(
        `${householdBase(householdId)}/receipts/${encodeURIComponent(receiptId)}`,
        { statusCodes: { 404: 'not_found' } },
      );
      return parseReceiptDetail(body);
    },

    async updateReceipt(householdId, receiptId, payload) {
      const body = await client.request<unknown>(
        `${householdBase(householdId)}/receipts/${encodeURIComponent(receiptId)}`,
        {
          method: 'PUT',
          body: payload,
          statusCodes: { 400: 'validation', 404: 'not_found', 409: 'receipt_immutable' },
        },
      );
      return parseReceiptDetail(body);
    },

    async confirmReceipt(householdId, receiptId, payload) {
      const body = await client.request<unknown>(
        `${householdBase(householdId)}/receipts/${encodeURIComponent(receiptId)}/confirm`,
        {
          method: 'POST',
          body: payload,
          statusCodes: { 400: 'validation', 404: 'not_found', 409: 'receipt_immutable' },
        },
      );
      return parseReceiptDetail(body);
    },

    async deleteReceipt(householdId, receiptId) {
      await client.request<null>(
        `${householdBase(householdId)}/receipts/${encodeURIComponent(receiptId)}`,
        {
          method: 'DELETE',
          statusCodes: { 404: 'not_found' },
        },
      );
    },

    async listStores(householdId) {
      const body = await client.request<unknown>(`${householdBase(householdId)}/stores`);
      return parseStoresResponse(body);
    },
  };
}
