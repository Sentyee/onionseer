import type { ReceiptRepository } from '@/src/features/receipts/domain/receiptRepository';
import type { Receipt, ReceiptLine, Store } from '@/src/features/receipts/domain/types';

/** Repositorio de tickets en memoria para tests de servicio y pantallas. */
export class MemoryReceiptRepository implements ReceiptRepository {
  readonly stores = new Map<string, Store>();
  readonly receipts = new Map<string, Receipt>();
  readonly lines = new Map<string, ReceiptLine[]>();

  clear(): void {
    this.stores.clear();
    this.receipts.clear();
    this.lines.clear();
  }

  seedStore(store: Store): void {
    this.stores.set(store.id, store);
  }

  seedReceiptWithLines(receipt: Receipt, lines: readonly ReceiptLine[] = []): void {
    this.receipts.set(receipt.id, receipt);
    this.lines.set(
      receipt.id,
      lines.map((line) => ({ ...line })),
    );
  }

  listStores(householdId: string): Store[] {
    return [...this.stores.values()]
      .filter((store) => store.householdId === householdId)
      .sort(
        (left, right) => left.name.localeCompare(right.name) || left.id.localeCompare(right.id),
      );
  }

  replaceStores(householdId: string, stores: readonly Store[]): void {
    for (const [id, store] of [...this.stores.entries()]) {
      if (store.householdId === householdId) {
        this.stores.delete(id);
      }
    }
    for (const store of stores) {
      this.stores.set(store.id, store);
    }
  }

  upsertStore(store: Store): void {
    this.stores.set(store.id, store);
  }

  listReceipts(householdId: string): Receipt[] {
    return [...this.receipts.values()]
      .filter((receipt) => receipt.householdId === householdId)
      .sort(
        (left, right) =>
          right.createdAt.localeCompare(left.createdAt) || right.id.localeCompare(left.id),
      );
  }

  getReceipt(householdId: string, receiptId: string): Receipt | null {
    const receipt = this.receipts.get(receiptId);
    return receipt && receipt.householdId === householdId ? receipt : null;
  }

  listLines(receiptId: string): ReceiptLine[] {
    return [...(this.lines.get(receiptId) ?? [])].sort(
      (left, right) => left.lineNo - right.lineNo || left.id.localeCompare(right.id),
    );
  }

  saveReceipt(receipt: Receipt): void {
    this.receipts.set(receipt.id, receipt);
  }

  saveLines(receiptId: string, lines: readonly ReceiptLine[]): void {
    this.lines.set(
      receiptId,
      lines.map((line) => ({ ...line })),
    );
  }

  saveReceiptWithLines(receipt: Receipt, lines: readonly ReceiptLine[]): void {
    this.saveReceipt(receipt);
    this.saveLines(receipt.id, lines);
  }

  deleteReceipt(householdId: string, receiptId: string): void {
    const receipt = this.getReceipt(householdId, receiptId);
    if (!receipt) {
      return;
    }
    this.receipts.delete(receiptId);
    this.lines.delete(receiptId);
  }
}
