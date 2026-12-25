import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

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

export const SHOPPING_SOURCES = ['AUTO_PRIORITY', 'MANUAL', 'RECIPE', 'DIET_SUGGESTION'] as const;
export type ShoppingSource = (typeof SHOPPING_SOURCES)[number];

export const SHOPPING_STATUSES = ['PENDING', 'BOUGHT'] as const;
export type ShoppingStatus = (typeof SHOPPING_STATUSES)[number];

export const FOOD_GROUPS = [
  'FRUTA',
  'VERDURA',
  'PROTEINA',
  'CEREAL',
  'LEGUMBRE',
  'LACTEO',
  'GRASA',
  'PLATO_PREPARADO',
  'OTROS',
] as const;
export type FoodGroup = (typeof FOOD_GROUPS)[number];

export const RECEIPT_LOCAL_STATUSES = [
  'PENDING_PARSE',
  'PENDING_REVIEW',
  'CONFIRM_PENDING',
  'CONFIRMED',
  'ERROR',
] as const;
export type ReceiptLocalStatus = (typeof RECEIPT_LOCAL_STATUSES)[number];

export const RECEIPT_SERVER_STATUSES = ['PENDING_REVIEW', 'CONFIRMED'] as const;
export type ReceiptServerStatus = (typeof RECEIPT_SERVER_STATUSES)[number];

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
    // Respaldo aditivo (V9 backend): grupo del catálogo/OFF cuando no hay alimento concreto.
    foodGroup: text('food_group', { enum: FOOD_GROUPS }),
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
      'ck_products_food_group',
      sql`food_group IS NULL OR food_group IN ('FRUTA', 'VERDURA', 'PROTEINA', 'CEREAL', 'LEGUMBRE', 'LACTEO', 'GRASA', 'PLATO_PREPARADO', 'OTROS')`,
    ),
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
    openedAt: text('opened_at'),
    thawedAt: text('thawed_at'),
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

// Lista de la compra compartida: tabla sincronizada (entidad shopping_item).
// Un AUTO_PRIORITY siempre pertenece a un producto; BOUGHT exige bought_at.
export const shoppingItems = sqliteTable(
  'shopping_items',
  {
    id: text('id').primaryKey(),
    householdId: text('household_id')
      .notNull()
      .references(() => households.id, { onDelete: 'cascade' }),
    productId: text('product_id'),
    name: text('name').notNull(),
    // Equivalente a quantity NUMERIC(12,3), en milésimas.
    quantityMilli: integer('quantity_milli').notNull(),
    unit: text('unit', { enum: UNITS }).notNull(),
    source: text('source', { enum: SHOPPING_SOURCES }).notNull(),
    status: text('status', { enum: SHOPPING_STATUSES }).notNull(),
    addedBy: text('added_by'),
    boughtBy: text('bought_by'),
    boughtAt: text('bought_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    deletedAt: text('deleted_at'),
    syncStatus: text('sync_status', { enum: SYNC_STATUSES }).notNull().default('SYNCED'),
    localRevision: integer('local_revision').notNull().default(0),
    rejectedReason: text('rejected_reason'),
    everSynced: integer('ever_synced', { mode: 'boolean' }).notNull().default(false),
  },
  (table) => [
    index('idx_shopping_items_household_updated').on(table.householdId, table.updatedAt),
    index('idx_shopping_items_household_status').on(table.householdId, table.status),
    check('ck_shopping_items_unit', sql`unit IN ('UNIT', 'G', 'KG', 'ML', 'L')`),
    check(
      'ck_shopping_items_source',
      sql`source IN ('AUTO_PRIORITY', 'MANUAL', 'RECIPE', 'DIET_SUGGESTION')`,
    ),
    check('ck_shopping_items_status', sql`status IN ('PENDING', 'BOUGHT')`),
    check('ck_shopping_items_quantity', sql`quantity_milli > 0`),
    check(
      'ck_shopping_items_bought_at',
      sql`(status = 'BOUGHT' AND bought_at IS NOT NULL) OR (status = 'PENDING' AND bought_at IS NULL)`,
    ),
    check(
      'ck_shopping_items_auto_product',
      sql`source <> 'AUTO_PRIORITY' OR product_id IS NOT NULL`,
    ),
    check(
      'ck_shopping_items_sync_status',
      sql`sync_status IN ('SYNCED', 'PENDING_UPSERT', 'PENDING_DELETE', 'REJECTED')`,
    ),
  ],
);

// Catálogo global de solo lectura: se sincroniza por REST, no viaja en el
// pull/push de ningún hogar. El upsert es idempotente por UUID.
export const foodCatalog = sqliteTable(
  'food_catalog',
  {
    id: text('id').primaryKey(),
    nameEs: text('name_es').notNull(),
    nameEn: text('name_en').notNull(),
    foodGroup: text('food_group', { enum: FOOD_GROUPS }).notNull(),
    defaultUnit: text('default_unit', { enum: UNITS }).notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  () => [
    check(
      'ck_food_catalog_group',
      sql`food_group IN ('FRUTA', 'VERDURA', 'PROTEINA', 'CEREAL', 'LEGUMBRE', 'LACTEO', 'GRASA', 'PLATO_PREPARADO', 'OTROS')`,
    ),
    check('ck_food_catalog_unit', sql`default_unit IN ('UNIT', 'G', 'KG', 'ML', 'L')`),
  ],
);

export const shelfLifeRules = sqliteTable(
  'shelf_life_rules',
  {
    id: text('id').primaryKey(),
    foodId: text('food_id').references(() => foodCatalog.id, { onDelete: 'cascade' }),
    foodGroup: text('food_group', { enum: FOOD_GROUPS }),
    location: text('location', { enum: LOCATIONS }),
    state: text('state', { enum: ITEM_STATES }).notNull(),
    days: integer('days').notNull(),
    notesEs: text('notes_es'),
    notesEn: text('notes_en'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_shelf_life_rules_updated').on(table.updatedAt),
    check('ck_shelf_life_rules_scope', sql`(food_id IS NOT NULL) <> (food_group IS NOT NULL)`),
    check(
      'ck_shelf_life_rules_group',
      sql`food_group IS NULL OR food_group IN ('FRUTA', 'VERDURA', 'PROTEINA', 'CEREAL', 'LEGUMBRE', 'LACTEO', 'GRASA', 'PLATO_PREPARADO', 'OTROS')`,
    ),
    check(
      'ck_shelf_life_rules_location',
      sql`location IS NULL OR location IN ('PANTRY', 'FRIDGE', 'FREEZER')`,
    ),
    check('ck_shelf_life_rules_state', sql`state IN ('SEALED', 'OPENED', 'THAWED')`),
    check(
      'ck_shelf_life_rules_location_state',
      sql`(state = 'THAWED' AND location IS NULL) OR (state IN ('SEALED', 'OPENED') AND location IS NOT NULL)`,
    ),
    check('ck_shelf_life_rules_days', sql`days > 0`),
  ],
);

// Metadatos de la última sincronización global del catálogo (fila única).
export const catalogSyncState = sqliteTable('catalog_sync_state', {
  id: text('id').primaryKey(),
  lastSyncedAt: text('last_synced_at'),
});

// Tiendas de tickets del hogar (caché de GET /stores; no forman parte del sync de inventario).
export const receiptStores = sqliteTable(
  'stores',
  {
    id: text('id').primaryKey(),
    householdId: text('household_id')
      .notNull()
      .references(() => households.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    normalizedName: text('normalized_name').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('uq_stores_household_normalized').on(table.householdId, table.normalizedName),
    index('idx_stores_household_name').on(table.householdId, table.name),
  ],
);

// Tickets locales: caché de los del servidor y borradores offline.
// Importes en céntimos enteros y cantidades en milésimas; `local_status` manda en la UI.
export const receipts = sqliteTable(
  'receipts',
  {
    id: text('id').primaryKey(),
    householdId: text('household_id')
      .notNull()
      .references(() => households.id, { onDelete: 'cascade' }),
    storeId: text('store_id'),
    storeName: text('store_name'),
    purchasedAt: text('purchased_at'),
    totalCents: integer('total_cents'),
    rawOcrText: text('raw_ocr_text').notNull(),
    localStatus: text('local_status', { enum: RECEIPT_LOCAL_STATUSES }).notNull(),
    serverStatus: text('server_status', { enum: RECEIPT_SERVER_STATUSES }),
    parserKey: text('parser_key'),
    errorReason: text('error_reason'),
    localDirty: integer('local_dirty', { mode: 'boolean' }).notNull().default(false),
    pendingConfirmation: integer('pending_confirmation', { mode: 'boolean' })
      .notNull()
      .default(false),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    confirmedAt: text('confirmed_at'),
  },
  (table) => [
    index('idx_receipts_household_created').on(table.householdId, table.createdAt),
    index('idx_receipts_household_status').on(table.householdId, table.localStatus),
    check(
      'ck_receipts_local_status',
      sql`local_status IN ('PENDING_PARSE', 'PENDING_REVIEW', 'CONFIRM_PENDING', 'CONFIRMED', 'ERROR')`,
    ),
    check(
      'ck_receipts_server_status',
      sql`server_status IS NULL OR server_status IN ('PENDING_REVIEW', 'CONFIRMED')`,
    ),
    check('ck_receipts_total', sql`total_cents IS NULL OR total_cents > 0`),
  ],
);

export const receiptLines = sqliteTable(
  'receipt_lines',
  {
    id: text('id').primaryKey(),
    receiptId: text('receipt_id')
      .notNull()
      .references(() => receipts.id, { onDelete: 'cascade' }),
    lineNo: integer('line_no').notNull(),
    rawText: text('raw_text'),
    parsedName: text('parsed_name').notNull(),
    quantityMilli: integer('quantity_milli').notNull(),
    unit: text('unit', { enum: UNITS }).notNull(),
    unitPriceCents: integer('unit_price_cents'),
    totalPriceCents: integer('total_price_cents').notNull(),
    matchedProductId: text('matched_product_id'),
    newProductId: text('new_product_id'),
    newProductCatalogFoodId: text('new_product_catalog_food_id'),
    newProductFoodGroup: text('new_product_food_group', { enum: FOOD_GROUPS }),
    location: text('location', { enum: LOCATIONS }).notNull(),
    printedExpiry: text('printed_expiry'),
    expiresOn: text('expires_on'),
    expirySource: text('expiry_source', { enum: EXPIRY_SOURCES }),
    // UUID de cliente del lote y del movimiento ADD que se crean al confirmar.
    // Se persisten para reintentar la confirmación y viajar igual por sync.
    lotId: text('lot_id'),
    movementId: text('movement_id'),
    lotQuantityMilli: integer('lot_quantity_milli'),
    lotUnit: text('lot_unit', { enum: UNITS }),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_receipt_lines_receipt_line').on(table.receiptId, table.lineNo),
    check('ck_receipt_lines_unit', sql`unit IN ('UNIT', 'G', 'KG', 'ML', 'L')`),
    check('ck_receipt_lines_quantity', sql`quantity_milli > 0`),
    check('ck_receipt_lines_unit_price', sql`unit_price_cents IS NULL OR unit_price_cents >= 0`),
    check('ck_receipt_lines_total_price', sql`total_price_cents >= 0`),
    check('ck_receipt_lines_product', sql`matched_product_id IS NULL OR new_product_id IS NULL`),
    check(
      'ck_receipt_lines_new_product_group',
      sql`new_product_food_group IS NULL OR new_product_food_group IN ('FRUTA', 'VERDURA', 'PROTEINA', 'CEREAL', 'LEGUMBRE', 'LACTEO', 'GRASA', 'PLATO_PREPARADO', 'OTROS')`,
    ),
    check('ck_receipt_lines_location', sql`location IN ('PANTRY', 'FRIDGE', 'FREEZER')`),
    check(
      'ck_receipt_lines_expiry_source',
      sql`expiry_source IS NULL OR expiry_source IN ('PRINTED', 'RULE', 'USER')`,
    ),
    check(
      'ck_receipt_lines_lot_unit',
      sql`lot_unit IS NULL OR lot_unit IN ('UNIT', 'G', 'KG', 'ML', 'L')`,
    ),
    check(
      'ck_receipt_lines_lot_quantity',
      sql`lot_quantity_milli IS NULL OR lot_quantity_milli > 0`,
    ),
    check(
      'ck_receipt_lines_lot_complete',
      sql`(lot_id IS NULL AND movement_id IS NULL AND lot_quantity_milli IS NULL AND lot_unit IS NULL) OR (lot_id IS NOT NULL AND movement_id IS NOT NULL AND lot_quantity_milli IS NOT NULL AND lot_unit IS NOT NULL)`,
    ),
  ],
);

export const databaseSchema = {
  households,
  appSettings,
  syncState,
  products,
  inventoryItems,
  inventoryMovements,
  shoppingItems,
  foodCatalog,
  shelfLifeRules,
  catalogSyncState,
  receiptStores,
  receipts,
  receiptLines,
};
