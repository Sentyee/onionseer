import type { AppDatabase } from '@/src/core/database/client';
import { createInventoryStoreForExecutor } from '@/src/features/inventory/data/inventoryStore';
import type { ReceiptConfirmationTransaction } from '../domain/confirmation';
import { createRawReceiptRepository } from './receiptRepository';

type Tx = Parameters<Parameters<AppDatabase['transaction']>[0]>[0];

/**
 * Transacción local que abarca tickets e inventario con la misma conexión
 * SQLite. Así un fallo a mitad de la confirmación no deja lotes huérfanos ni
 * un ticket marcado como confirmado sin sus productos/lotes/movimientos.
 */
export function createSqliteReceiptConfirmationTransaction(
  db: AppDatabase,
): ReceiptConfirmationTransaction {
  return {
    run(_householdId, work) {
      return db.transaction((tx: Tx) =>
        work({
          receipts: createRawReceiptRepository(tx),
          inventory: createInventoryStoreForExecutor(tx),
        }),
      );
    },
  };
}
