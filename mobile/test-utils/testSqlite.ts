import { drizzle } from 'drizzle-orm/expo-sqlite';
import { DatabaseSync, type StatementSync } from 'node:sqlite';

import { databaseSchema } from '@/src/core/database/schema';
import type { AppDatabase } from '@/src/core/database/client';
import migrations from '../drizzle/migrations';

type BindValue = null | number | bigint | string | Uint8Array;

function normalizeParams(params: unknown): BindValue[] {
  if (params === undefined || params === null) {
    return [];
  }
  if (Array.isArray(params)) {
    return params as BindValue[];
  }
  return [params as BindValue];
}

function createStatementAdapter(statement: StatementSync) {
  const runStatement = statement.run.bind(statement) as unknown as (...params: BindValue[]) => {
    changes: number | bigint;
    lastInsertRowid: number | bigint;
  };
  const allStatement = statement.all.bind(statement) as unknown as (
    ...params: BindValue[]
  ) => Record<string, unknown>[];
  const getStatement = statement.get.bind(statement) as unknown as (
    ...params: BindValue[]
  ) => Record<string, unknown> | undefined;

  return {
    executeSync(params?: unknown) {
      const values = normalizeParams(params);
      const result = runStatement(...values);
      return {
        changes: Number(result.changes),
        lastInsertRowId: Number(result.lastInsertRowid),
        getAllSync: () => allStatement(...values),
        getFirstSync: () => getStatement(...values) ?? null,
        resetSync: () => {},
      };
    },
    executeForRawResultSync(params?: unknown) {
      const values = normalizeParams(params);
      statement.setReturnArrays(true);
      return {
        changes: 0,
        lastInsertRowId: 0,
        getAllSync: () => allStatement(...values),
        getFirstSync: () => getStatement(...values) ?? null,
        resetSync: () => {},
      };
    },
  };
}

class TestExpoSqliteClient {
  constructor(private readonly database: DatabaseSync) {}

  execSync(source: string): void {
    this.database.exec(source);
  }

  prepareSync(source: string) {
    return createStatementAdapter(this.database.prepare(source));
  }
}

function applyMigrations(database: DatabaseSync): void {
  const entries = [...migrations.journal.entries].sort((left, right) => left.idx - right.idx);
  for (const entry of entries) {
    const key = `m${String(entry.idx).padStart(4, '0')}`;
    const sql = migrations.migrations[key];
    if (!sql) {
      throw new Error(`Migración de test no encontrada: ${key}`);
    }
    for (const statement of sql.split('--> statement-breakpoint')) {
      const trimmed = statement.trim();
      if (trimmed.length > 0) {
        database.exec(trimmed);
      }
    }
  }
}

/**
 * SQLite en memoria para tests: usa `node:sqlite` (Node 22 LTS) con el mismo
 * esquema y las mismas migraciones Drizzle que la app, sin tocar el módulo
 * nativo de Expo.
 */
export function createTestSqliteDatabase(): { db: AppDatabase; raw: DatabaseSync } {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON;');
  applyMigrations(raw);
  raw.exec('PRAGMA foreign_keys = ON;');
  const client = new TestExpoSqliteClient(raw);
  const db = drizzle(client as unknown as Parameters<typeof drizzle>[0], {
    schema: databaseSchema,
  });
  return { db, raw };
}
