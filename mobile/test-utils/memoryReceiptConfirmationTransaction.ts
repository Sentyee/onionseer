import type { ReceiptConfirmationTransaction } from '@/src/features/receipts/domain/confirmation';
import type { MemoryReceiptRepository } from './memoryReceiptRepository';
import type { MemoryInventoryStore } from './memoryInventoryStore';

/**
 * Transacción en memoria equivalente a la SQLite compartida: si el trabajo
 * falla, restaura tickets y también inventario (MemoryInventoryStore ya hace
 * rollback de sus mapas dentro de runInTransaction).
 */
export function memoryReceiptConfirmationTransaction(
  receipts: MemoryReceiptRepository,
  inventory: MemoryInventoryStore,
): ReceiptConfirmationTransaction {
  return {
    run(_householdId, work) {
      const receiptSnapshot = new Map(
        [...receipts.receipts.entries()].map(([id, value]) => [id, { ...value }]),
      );
      const lineSnapshot = new Map(
        [...receipts.lines.entries()].map(([id, value]) => [
          id,
          value.map((line) => ({ ...line })),
        ]),
      );
      const storeSnapshot = new Map(
        [...receipts.stores.entries()].map(([id, value]) => [id, { ...value }]),
      );
      try {
        return inventory.runInTransaction(_householdId, () => work({ receipts, inventory }));
      } catch (error) {
        receipts.receipts.clear();
        for (const [id, value] of receiptSnapshot) {
          receipts.receipts.set(id, value);
        }
        receipts.lines.clear();
        for (const [id, value] of lineSnapshot) {
          receipts.lines.set(id, value);
        }
        receipts.stores.clear();
        for (const [id, value] of storeSnapshot) {
          receipts.stores.set(id, value);
        }
        throw error;
      }
    },
  };
}
