/**
 * Tipos y enums del inventario en el dominio (TypeScript puro).
 *
 * Los valores coinciden con los de la API y con el esquema SQLite local; hay un
 * test de paridad para que no se desalineen. Las cantidades viajan en el dominio
 * como enteros en milésimas (`*Milli`) para evitar errores de coma flotante.
 */

import type {
  FoodCatalogEntry,
  FoodGroup,
  ShelfLifeRule,
} from '@/src/features/catalog/domain/catalog';

export const LOCATIONS = ['PANTRY', 'FRIDGE', 'FREEZER'] as const;
export type Location = (typeof LOCATIONS)[number];

export const ITEM_STATES = ['SEALED', 'OPENED', 'THAWED'] as const;
export type ItemState = (typeof ITEM_STATES)[number];

export const ITEM_KINDS = ['INGREDIENT', 'PREPARED_DISH'] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

export const UNITS = ['UNIT', 'G', 'KG', 'ML', 'L'] as const;
export type Unit = (typeof UNITS)[number];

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

export const SYNC_STATUSES = ['SYNCED', 'PENDING_UPSERT', 'PENDING_DELETE', 'REJECTED'] as const;
export type SyncStatus = (typeof SYNC_STATUSES)[number];

/** Los movimientos son inmutables: nunca se marcan como PENDING_DELETE. */
export const MOVEMENT_SYNC_STATUSES = ['SYNCED', 'PENDING_UPSERT', 'REJECTED'] as const;
export type MovementSyncStatus = (typeof MOVEMENT_SYNC_STATUSES)[number];

export interface Product {
  id: string;
  householdId: string;
  catalogFoodId: string | null;
  name: string;
  barcode: string | null;
  /** Respaldo de grupo (V9 backend) cuando no hay alimento concreto en el catálogo. */
  foodGroup: FoodGroup | null;
  defaultUnit: Unit;
  isPriority: boolean;
  minQuantityMilli: number | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  syncStatus: SyncStatus;
  localRevision: number;
  rejectedReason: string | null;
  /** true si el servidor ya conoce la fila (sirve para decidir borrado físico o lógico). */
  everSynced: boolean;
}

export interface InventoryItem {
  id: string;
  householdId: string;
  productId: string | null;
  kind: ItemKind;
  quantityMilli: number;
  unit: Unit;
  location: Location;
  state: ItemState;
  purchasedOn: string | null;
  printedExpiry: string | null;
  locationSince: string;
  openedAt: string | null;
  thawedAt: string | null;
  expiresOn: string | null;
  expirySource: ExpirySource | null;
  recipeRef: string | null;
  portions: number | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  syncStatus: SyncStatus;
  localRevision: number;
  rejectedReason: string | null;
  everSynced: boolean;
}

export interface InventoryMovement {
  id: string;
  householdId: string;
  itemId: string;
  userId: string | null;
  type: MovementType;
  quantityDeltaMilli: number | null;
  fromLocation: Location | null;
  toLocation: Location | null;
  reason: string | null;
  createdAt: string;
  syncStatus: MovementSyncStatus;
  rejectedReason: string | null;
}

/** Datos que el usuario introduce para un producto. */
export interface ProductInput {
  name: string;
  barcode?: string | null;
  defaultUnit: Unit;
  catalogFoodId?: string | null;
  foodGroup?: FoodGroup | null;
  isPriority?: boolean;
  minQuantityMilli?: number | null;
}

/** Datos ya normalizados (milésimas, fechas ISO) para crear o editar un lote. */
export interface ItemDetailsInput {
  kind: ItemKind;
  productId: string | null;
  /** Solo para creación rápida de producto desde el formulario de lote. */
  newProduct: ProductInput | null;
  quantityMilli: number;
  unit: Unit;
  state: ItemState;
  purchasedOn: string | null;
  printedExpiry: string | null;
  expiresOn: string | null;
  /**
   * true si el usuario tocó la fecha de caducidad: se guarda como USER (o se
   * borra si queda vacía). false o ausente con expiresOn informado mantiene el
   * comportamiento manual clásico; false sin fecha deja que el motor calcule.
   */
  expiryEdited?: boolean;
  recipeRef: string | null;
  portions: number | null;
}

/** Dependencias puras de los casos de uso: reloj, UUID y datos para la caducidad. */
export interface InventoryContext {
  now(): string;
  newId(): string;
  /** Catálogo/rules cacheados para calcular la vida útil; ausente = sin reglas. */
  catalog?: ExpiryCatalogLookup;
  /** Zona horaria del hogar (IANA); por defecto UTC si no se inyecta. */
  timezoneFor?: (householdId: string) => string;
}

/** Resultado de crear o editar un lote (y su producto si se creó al vuelo). */
export interface ItemMutationResult {
  item: InventoryItem;
  movement: InventoryMovement;
  product: Product | null;
}

export type DeleteItemResult = { mode: 'hard' } | { mode: 'soft'; item: InventoryItem };

export type DeleteProductResult = { mode: 'hard' } | { mode: 'soft'; product: Product };

/**
 * Resultado de consumir o tirar una cantidad de un lote. Si el lote nunca se
 * sincronizó y se agota, se borra físicamente en local (sin movimiento que
 * enviar al servidor). En el resto de casos queda el lote y el movimiento.
 */
export type QuantityActionResult =
  | { mode: 'updated'; item: InventoryItem; movement: InventoryMovement }
  | { mode: 'soft_deleted'; item: InventoryItem; movement: InventoryMovement }
  | { mode: 'hard_deleted'; item: null; movement: null };

/**
 * Contrato entre los casos de uso (dominio) y el repositorio local (SQLite/Drizzle).
 * Cada método de escritura es una única transacción atómica en la implementación.
 */
export interface InventoryStore {
  listProducts(householdId: string): Product[];
  getProduct(householdId: string, productId: string): Product | null;
  listItems(householdId: string, location: Location): InventoryItem[];
  getItem(householdId: string, itemId: string): InventoryItem | null;
  countActiveItems(householdId: string, productId: string): number;
  /** Cambios pendientes de enviar (PENDING_UPSERT / PENDING_DELETE); no incluye REJECTED. */
  countPendingChanges(householdId: string): number;
  countRejectedChanges(householdId: string): number;

  saveProduct(product: Product): void;
  saveItem(item: InventoryItem, movement: InventoryMovement | null): void;
  saveProductAndItem(
    product: Product,
    item: InventoryItem,
    movement: InventoryMovement | null,
  ): void;
  deleteItemHard(householdId: string, itemId: string): void;
  deleteProductHard(householdId: string, productId: string): void;
}

/** Acceso de solo lectura al catálogo y reglas cacheados que necesita la caducidad. */
export interface ExpiryCatalogLookup {
  getFood(foodId: string): FoodCatalogEntry | null;
  listRules(): readonly ShelfLifeRule[];
}

export function isLocation(value: unknown): value is Location {
  return typeof value === 'string' && (LOCATIONS as readonly string[]).includes(value);
}

export function isUnit(value: unknown): value is Unit {
  return typeof value === 'string' && (UNITS as readonly string[]).includes(value);
}

export function isItemState(value: unknown): value is ItemState {
  return typeof value === 'string' && (ITEM_STATES as readonly string[]).includes(value);
}

export function isItemKind(value: unknown): value is ItemKind {
  return typeof value === 'string' && (ITEM_KINDS as readonly string[]).includes(value);
}
