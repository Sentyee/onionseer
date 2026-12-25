import { and, asc, desc, eq } from 'drizzle-orm';

import type { AppDatabase } from '@/src/core/database/client';
import { receiptLines, receiptStores, receipts } from '@/src/core/database/schema';
import type { ReceiptRepository } from '../domain/receiptRepository';
import type { Receipt, ReceiptLine, Store } from '../domain/types';
import {
  receiptFromRow,
  receiptLineFromRow,
  receiptLineToRow,
  receiptToRow,
  receiptUpdateSet,
  storeFromRow,
  storeToRow,
} from './mappers';

type QueryExecutor = Pick<AppDatabase, 'select' | 'insert' | 'update' | 'delete'>;

/** Repositorio crudo sobre un ejecutor (conexión o transacción Drizzle). */
export function createRawReceiptRepository(exec: QueryExecutor): ReceiptRepository {
  return {
    listStores(householdId) {
      return exec
        .select()
        .from(receiptStores)
        .where(eq(receiptStores.householdId, householdId))
        .orderBy(asc(receiptStores.name), asc(receiptStores.id))
        .all()
        .map(storeFromRow);
    },

    replaceStores(householdId, stores) {
      exec.delete(receiptStores).where(eq(receiptStores.householdId, householdId)).run();
      for (const store of stores) {
        exec.insert(receiptStores).values(storeToRow(store)).run();
      }
    },

    upsertStore(store) {
      const row = storeToRow(store);
      exec
        .insert(receiptStores)
        .values(row)
        .onConflictDoUpdate({ target: receiptStores.id, set: row })
        .run();
    },

    listReceipts(householdId) {
      return exec
        .select()
        .from(receipts)
        .where(eq(receipts.householdId, householdId))
        .orderBy(desc(receipts.createdAt), desc(receipts.id))
        .all()
        .map(receiptFromRow);
    },

    getReceipt(householdId, receiptId) {
      const row = exec
        .select()
        .from(receipts)
        .where(and(eq(receipts.householdId, householdId), eq(receipts.id, receiptId)))
        .get();
      return row ? receiptFromRow(row) : null;
    },

    listLines(receiptId) {
      return exec
        .select()
        .from(receiptLines)
        .where(eq(receiptLines.receiptId, receiptId))
        .orderBy(asc(receiptLines.lineNo), asc(receiptLines.id))
        .all()
        .map(receiptLineFromRow);
    },

    saveReceipt(receipt) {
      const row = receiptToRow(receipt);
      exec
        .insert(receipts)
        .values(row)
        .onConflictDoUpdate({
          target: receipts.id,
          set: receiptUpdateSet(receipt),
        })
        .run();
    },

    saveLines(receiptId, lines) {
      exec.delete(receiptLines).where(eq(receiptLines.receiptId, receiptId)).run();
      for (const line of lines) {
        exec.insert(receiptLines).values(receiptLineToRow(line)).run();
      }
    },

    saveReceiptWithLines(receipt, lines) {
      const row = receiptToRow(receipt);
      exec
        .insert(receipts)
        .values(row)
        .onConflictDoUpdate({
          target: receipts.id,
          set: receiptUpdateSet(receipt),
        })
        .run();
      exec.delete(receiptLines).where(eq(receiptLines.receiptId, receipt.id)).run();
      for (const line of lines) {
        exec.insert(receiptLines).values(receiptLineToRow(line)).run();
      }
    },

    deleteReceipt(householdId, receiptId) {
      exec.delete(receiptLines).where(eq(receiptLines.receiptId, receiptId)).run();
      exec
        .delete(receipts)
        .where(and(eq(receipts.householdId, householdId), eq(receipts.id, receiptId)))
        .run();
    },
  };
}

export function createSqliteReceiptRepository(db: AppDatabase): ReceiptRepository {
  const top = createRawReceiptRepository(db);
  const inTransaction = <T>(work: (repository: ReceiptRepository) => T): T =>
    db.transaction((tx) => work(createRawReceiptRepository(tx)));

  return {
    listStores: (householdId) => top.listStores(householdId),
    replaceStores: (householdId, stores) =>
      inTransaction((tx) => tx.replaceStores(householdId, stores)),
    upsertStore: (store) => inTransaction((tx) => tx.upsertStore(store)),
    listReceipts: (householdId) => top.listReceipts(householdId),
    getReceipt: (householdId, receiptId) => top.getReceipt(householdId, receiptId),
    listLines: (receiptId) => top.listLines(receiptId),
    saveReceipt: (receipt) => inTransaction((tx) => tx.saveReceipt(receipt)),
    saveLines: (receiptId, lines) => inTransaction((tx) => tx.saveLines(receiptId, lines)),
    saveReceiptWithLines: (receipt, lines) =>
      inTransaction((tx) => tx.saveReceiptWithLines(receipt, lines)),
    deleteReceipt: (householdId, receiptId) =>
      inTransaction((tx) => tx.deleteReceipt(householdId, receiptId)),
  };
}

export type { Receipt, ReceiptLine, Store };
