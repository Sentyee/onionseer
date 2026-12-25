import type { TFunction } from 'i18next';

import type { ReceiptLocalStatus, ReceiptServerStatus } from './types';

export function receiptStatusLabelKey(status: ReceiptLocalStatus | ReceiptServerStatus): string {
  return `receipts.status.${status}`;
}

export function receiptStatusTone(
  status: ReceiptLocalStatus,
): 'neutral' | 'success' | 'warning' | 'danger' {
  switch (status) {
    case 'CONFIRMED':
      return 'success';
    case 'CONFIRM_PENDING':
    case 'PENDING_REVIEW':
      return 'warning';
    case 'ERROR':
      return 'danger';
    case 'PENDING_PARSE':
    default:
      return 'neutral';
  }
}

export function receiptErrorReasonKey(reason: string | null): string {
  switch (reason) {
    case 'receipt_text_mismatch':
      return 'errors.receipt_text_mismatch';
    case 'receipt_immutable':
      return 'errors.receipt_immutable';
    case 'validation':
      return 'receipts.errors.validation';
    case 'not_found':
      return 'receipts.errors.notFound';
    case 'forbidden':
      return 'errors.forbidden';
    case 'server':
      return 'errors.server';
    case 'timeout':
      return 'errors.timeout';
    case 'network':
      return 'errors.network';
    default:
      return 'receipts.errors.unknown';
  }
}

export function formatReceiptDate(t: TFunction, purchasedAt: string | null): string {
  return purchasedAt ?? t('receipts.list.noDate');
}
