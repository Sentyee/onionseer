import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * Esquema local SQLite (fuente de verdad offline de la app).
 *
 * - Los instantes se guardan como texto ISO-8601 UTC y las fechas como YYYY-MM-DD,
 *   igual que viajan en la API.
 * - Las cantidades del backend (NUMERIC(12,3)) se guardan como enteros en
 *   milésimas (`*_milli`). Así las sumas y comparaciones son exactas y no
 *   arrastramos errores de coma flotante.
 * - Los estados de sincronización están preparados para el motor del tramo 2d:
 *   PENDING_UPSERT / PENDING_DELETE se envían, REJECTED no se reintenta y
 *   SYNCED es el estado de una fila alineada con el servidor.
 *   `local_revision` se incrementa en cada escritura local para saber si una
 *   fila cambió mientras su push estaba en vuelo.
 */

export const SYNC_STATUSES = ['SYNCED', 'PENDING_UPSERT', 'PENDING_DELETE', 'REJECTED'] as const;
export type SyncStatus = (typeof SYNC_STATUSES)[number];

export const UNITS = ['UNIT', 'G', 'KG', 'ML', 'L'] as const;
export type Unit = (typeof UNITS)[number];

export const LOCATIONS = ['PANTRY', 'FRIDGE', 'FREEZER'] as const;
export type Location = (typeof LOCATIONS)[number];

export const ITEM_STATES = ['SEALED', 'OPENED', 'THAWED'] as const;
export type ItemState = (typeof ITEM_STATES)[number];

export const ITEM_KINDS = ['INGREDIENT', 'PREPARED_DISH'] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

export const EXPIRY_SOURCES = ['PRINTED', 'RULE', 'USER'] as const;
export type ExpirySource = (typeof EXPIRY_SOURCES)[number];

export const MOVEMENT_TYPES = [
  'ADD',
  'CONSUME',
  'DISCARD',
  'MOVE',
  'OPEN',
  'THAW',
  'ADJUST',
] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

export const HOUSEHOLD_ROLES = ['ADMIN', 'MEMBER'] as const;
export type HouseholdRole = (typeof HOUSEHOLD_ROLES)[number];

// Caché de los hogares del usuario (no viajan por /sync; se refrescan por REST).
export const households = sqliteTable(
  'households',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    currency: text('currency').notNull(),
    timezone: text('timezone').notNull(),
    role: text('role', { enum: HOUSEHOLD_ROLES }).notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  () => [check('ck_households_role', sql`role IN ('ADMIN', 'MEMBER')`)],
);

// Ajustes locales en clave/valor (p. ej. active_household_id).
export const appSettings = sqliteTable('app_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

// Cursor de sincronización por hogar (lo usará el motor en 2d).
export const syncState = sqliteTable('sync_state', {
  householdId: text('household_id')
    .primaryKey()
    .references(() => households.id, { onDelete: 'cascade' }),
  cursor: text('cursor'),
  lastSyncedAt: text('last_synced_at'),
});

export const products = sqliteTable(
  'products',
  {
    id: text('id').primaryKey(),
    householdId: text('household_id')
      .notNull()
      .references(() => households.id, { onDelete: 'cascade' }),
    catalogFoodId: text('catalog_food_id'),
    name: text('name').notNull(),
    barcode: text('barcode'),
    defaultUnit: text('default_unit', { enum: UNITS }).notNull(),
    isPriority: integer('is_priority', { mode: 'boolean' }).notNull().default(false),
    // Equivalente a min_quantity NUMERIC(12,3), en milésimas.
    minQuantityMilli: integer('min_quantity_milli'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    deletedAt: text('deleted_at'),
    syncStatus: text('sync_status', { enum: SYNC_STATUSES }).notNull().default('SYNCED'),
    localRevision: integer('local_revision').notNull().default(0),
    rejectedReason: text('rejected_reason'),
    // true si el servidor ya conoce esta fila (pull aplicado o push APPLIED).
    // Solo las filas nunca sincronizadas se borran físicamente en local.
    everSynced: integer('ever_synced', { mode: 'boolean' }).notNull().default(false),
  },
  (table) => [
    index('idx_products_household_updated').on(table.householdId, table.updatedAt),
    check('ck_products_unit', sql`default_unit IN ('UNIT', 'G', 'KG', 'ML', 'L')`),
    check(
      'ck_products_sync_status',
      sql`sync_status IN ('SYNCED', 'PENDING_UPSERT', 'PENDING_DELETE', 'REJECTED')`,
    ),
    check('ck_products_priority_min', sql`NOT is_priority OR min_quantity_milli IS NOT NULL`),
    check('ck_products_min_quantity', sql`min_quantity_milli IS NULL OR min_quantity_milli > 0`),
  ],
);

export const inventoryItems = sqliteTable(
  'inventory_items',
  {
    id: text('id').primaryKey(),
    householdId: text('household_id')
      .notNull()
      .references(() => households.id, { onDelete: 'cascade' }),
    productId: text('product_id'),
    kind: text('kind', { enum: ITEM_KINDS }).notNull(),
    // Equivalente a quantity NUMERIC(12,3), en milésimas.
    quantityMilli: integer('quantity_milli').notNull(),
    unit: text('unit', { enum: UNITS }).notNull(),
    location: text('location', { enum: LOCATIONS }).notNull(),
    state: text('state', { enum: ITEM_STATES }).notNull(),
    purchasedOn: text('purchased_on'),
    printedExpiry: text('printed_expiry'),
    locationSince: text('location_since').notNull(),
    expiresOn: text('expires_on'),
    expirySource: text('expiry_source', { enum: EXPIRY_SOURCES }),
    recipeRef: text('recipe_ref'),
    portions: integer('portions'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    deletedAt: text('deleted_at'),
    syncStatus: text('sync_status', { enum: SYNC_STATUSES }).notNull().default('SYNCED'),
    localRevision: integer('local_revision').notNull().default(0),
    rejectedReason: text('rejected_reason'),
    everSynced: integer('ever_synced', { mode: 'boolean' }).notNull().default(false),
  },
  (table) => [
    index('idx_items_household_updated').on(table.householdId, table.updatedAt),
    index('idx_items_household_location').on(table.householdId, table.location),
    check('ck_items_kind', sql`kind IN ('INGREDIENT', 'PREPARED_DISH')`),
    check(
      'ck_items_product_kind',
      sql`(kind = 'INGREDIENT' AND product_id IS NOT NULL) OR (kind = 'PREPARED_DISH' AND product_id IS NULL)`,
    ),
    check('ck_items_unit', sql`unit IN ('UNIT', 'G', 'KG', 'ML', 'L')`),
    check('ck_items_location', sql`location IN ('PANTRY', 'FRIDGE', 'FREEZER')`),
    check('ck_items_state', sql`state IN ('SEALED', 'OPENED', 'THAWED')`),
    check('ck_items_quantity', sql`quantity_milli >= 0`),
    check(
      'ck_items_expiry_source',
      sql`expiry_source IS NULL OR expiry_source IN ('PRINTED', 'RULE', 'USER')`,
    ),
    check('ck_items_expiry_pair', sql`(expires_on IS NULL) = (expiry_source IS NULL)`),
    check(
      'ck_items_sync_status',
      sql`sync_status IN ('SYNCED', 'PENDING_UPSERT', 'PENDING_DELETE', 'REJECTED')`,
    ),
  ],
);

export const inventoryMovements = sqliteTable(
  'inventory_movements',
  {
    id: text('id').primaryKey(),
    householdId: text('household_id')
      .notNull()
      .references(() => households.id, { onDelete: 'cascade' }),
    itemId: text('item_id')
      .notNull()
      .references(() => inventoryItems.id, { onDelete: 'cascade' }),
    userId: text('user_id'),
    type: text('type', { enum: MOVEMENT_TYPES }).notNull(),
    // Equivalente a quantity_delta NUMERIC(12,3), en milésimas.
    quantityDeltaMilli: integer('quantity_delta_milli'),
    fromLocation: text('from_location', { enum: LOCATIONS }),
    toLocation: text('to_location', { enum: LOCATIONS }),
    reason: text('reason'),
    createdAt: text('created_at').notNull(),
    // Los movimientos son inmutables: no se editan ni se borran localmente.
    syncStatus: text('sync_status', { enum: SYNC_STATUSES }).notNull().default('SYNCED'),
    rejectedReason: text('rejected_reason'),
  },
  (table) => [
    index('idx_movements_item_created').on(table.itemId, table.createdAt),
    index('idx_movements_household_created').on(table.householdId, table.createdAt),
    check(
      'ck_movements_type',
      sql`type IN ('ADD', 'CONSUME', 'DISCARD', 'MOVE', 'OPEN', 'THAW', 'ADJUST')`,
    ),
    check(
      'ck_movements_from_location',
      sql`from_location IS NULL OR from_location IN ('PANTRY', 'FRIDGE', 'FREEZER')`,
    ),
    check(
      'ck_movements_to_location',
      sql`to_location IS NULL OR to_location IN ('PANTRY', 'FRIDGE', 'FREEZER')`,
    ),
    check('ck_movements_sync_status', sql`sync_status IN ('SYNCED', 'PENDING_UPSERT', 'REJECTED')`),
  ],
);

export const databaseSchema = {
  households,
  appSettings,
  syncState,
  products,
  inventoryItems,
  inventoryMovements,
};
