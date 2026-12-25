import type { Receipt, ReceiptLine, Store } from './types';

/**
 * Contrato de persistencia local de tickets (SQLite/Drizzle en la app,
 * implementación en memoria en tests). Cada escritura compuesta es atómica.
 */
export interface ReceiptRepository {
  listStores(householdId: string): Store[];
  replaceStores(householdId: string, stores: readonly Store[]): void;
  upsertStore(store: Store): void;

  listReceipts(householdId: string): Receipt[];
  getReceipt(householdId: string, receiptId: string): Receipt | null;
  listLines(receiptId: string): ReceiptLine[];

  saveReceipt(receipt: Receipt): void;
  saveLines(receiptId: string, lines: readonly ReceiptLine[]): void;
  saveReceiptWithLines(receipt: Receipt, lines: readonly ReceiptLine[]): void;
  deleteReceipt(householdId: string, receiptId: string): void;
}
