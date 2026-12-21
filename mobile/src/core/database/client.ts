import { drizzle, type ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';
import { migrate } from 'drizzle-orm/expo-sqlite/migrator';
import { openDatabaseSync } from 'expo-sqlite';

import migrations from '../../../drizzle/migrations';
import { databaseSchema } from './schema';

export type AppDatabase = ExpoSQLiteDatabase<typeof databaseSchema>;

const DATABASE_NAME = 'onionseer.db';

let database: AppDatabase | null = null;

/**
 * Devuelve la conexión SQLite única de la app (síncrona).
 * Se abre de forma perezosa para que los tests puedan importar módulos sin
 * tocar el módulo nativo.
 */
export function getDatabase(): AppDatabase {
  if (!database) {
    const sqlite = openDatabaseSync(DATABASE_NAME);
    sqlite.execSync('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
    database = drizzle(sqlite, { schema: databaseSchema });
  }
  return database;
}

/**
 * Aplica las migraciones pendientes al abrir la app. `migrate` de Drizzle usa
 * su propia tabla de control, así que las migraciones ya aplicadas se saltan.
 */
export async function initializeDatabase(): Promise<AppDatabase> {
  const db = getDatabase();
  await migrate(db, migrations);
  return db;
}

/** Solo para tests: permite sustituir la conexión o cerrarla. */
export function setDatabaseForTests(next: AppDatabase | null): void {
  database = next;
}
