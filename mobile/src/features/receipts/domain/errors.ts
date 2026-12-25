export type ReceiptErrorCode =
  'not_found' | 'immutable' | 'validation' | 'delete_offline' | 'not_ready' | 'already_parsed';

const DEFAULT_KEYS: Record<ReceiptErrorCode, string> = {
  not_found: 'receipts.errors.notFound',
  immutable: 'receipts.errors.immutable',
  validation: 'receipts.errors.validation',
  delete_offline: 'receipts.errors.deleteOffline',
  not_ready: 'receipts.errors.notReady',
  already_parsed: 'receipts.errors.alreadyParsed',
};

/** Error de dominio de tickets con código estable y clave i18n traducible. */
export class ReceiptError extends Error {
  readonly code: ReceiptErrorCode;
  readonly key: string;

  constructor(code: ReceiptErrorCode, key: string = DEFAULT_KEYS[code]) {
    super(key);
    this.name = 'ReceiptError';
    this.code = code;
    this.key = key;
  }
}

export function receiptErrorKey(error: unknown): string {
  if (error instanceof ReceiptError) {
    return error.key;
  }
  if (error instanceof Error && 'key' in error && typeof error.key === 'string') {
    return error.key;
  }
  return 'errors.unknown';
}
