import { FOOD_GROUPS, type FoodGroup } from '@/src/features/catalog/domain/catalog';
import type { Unit } from '@/src/features/inventory/domain/types';
import type { ReceiptLocalStatus } from '@/src/features/receipts/domain/types';

/**
 * Modelo puro de precios: observaciones derivadas de los tickets confirmados
 * del propio hogar, agrupadas por unidad base (kg, litro o unidad). Los
 * importes se guardan en céntimos enteros y los precios normalizados como
 * enteros escalados a 4 decimales para no depender de coma flotante.
 */

export const PRICE_BASE_UNITS = ['KG', 'L', 'UNIT'] as const;
export type PriceBaseUnit = (typeof PRICE_BASE_UNITS)[number];

export const SIN_CLASIFICAR = 'SIN_CLASIFICAR' as const;
export type PriceFoodGroup = FoodGroup | typeof SIN_CLASIFICAR;

/** Orden canónico de grupos en el gasto mensual (coincide con el backend). */
export const PRICE_GROUP_ORDER: readonly PriceFoodGroup[] = [...FOOD_GROUPS, SIN_CLASIFICAR];

export const PRICE_COMPARISON_RANKS = ['SINGLE_STORE', 'CHEAPEST', 'MORE_EXPENSIVE'] as const;
export type PriceComparisonRank = (typeof PRICE_COMPARISON_RANKS)[number];

/** Fila mínima de un ticket local (la consulta solo trae CONFIRMED del hogar). */
export interface PriceReceiptRecord {
  id: string;
  householdId: string;
  storeId: string | null;
  storeName: string | null;
  purchasedAt: string | null;
  localStatus: ReceiptLocalStatus;
}

/** Línea de ticket necesaria para construir una observación de precio. */
export interface PriceReceiptLineRecord {
  id: string;
  receiptId: string;
  matchedProductId: string | null;
  newProductId: string | null;
  quantityMilli: number;
  unit: Unit;
  unitPriceCents: number | null;
  totalPriceCents: number;
}

export interface PriceStoreRecord {
  id: string;
  householdId: string;
  name: string;
}

/** Producto del hogar, incluidos los borrados lógicamente. */
export interface PriceProductRecord {
  id: string;
  householdId: string;
  catalogFoodId: string | null;
  name: string;
  foodGroup: FoodGroup | null;
  deletedAt: string | null;
}

export interface PriceFoodRecord {
  id: string;
  foodGroup: FoodGroup;
}

/** Lectura local completa y ya filtrada al hogar activo. */
export interface PricesLocalSnapshot {
  householdId: string;
  timezone: string;
  receipts: readonly PriceReceiptRecord[];
  receiptLines: readonly PriceReceiptLineRecord[];
  stores: readonly PriceStoreRecord[];
  products: readonly PriceProductRecord[];
  foods: readonly PriceFoodRecord[];
}

/** Observación ya normalizada por línea de ticket confirmado. */
export interface PriceObservation {
  receiptLineId: string;
  productId: string;
  storeId: string;
  storeName: string;
  observedOn: string;
  totalPriceCents: number;
  unitPriceCents: number;
  normalizedPriceScaled4: bigint;
  baseUnit: PriceBaseUnit;
}

export interface PriceProductInfo {
  productId: string;
  productName: string;
  foodGroup: PriceFoodGroup;
}

export interface PriceHistoryEntry {
  receiptLineId: string;
  storeId: string;
  storeName: string;
  observedOn: string;
  unitPriceCents: number;
  normalizedPriceScaled4: bigint;
  baseUnit: PriceBaseUnit;
}

export interface PriceHistoryResult {
  productId: string;
  productName: string;
  foodGroup: PriceFoodGroup;
  from: string | null;
  to: string | null;
  observations: PriceHistoryEntry[];
}

export interface PriceComparisonStore {
  storeId: string;
  storeName: string;
  latestNormalizedPriceScaled4: bigint;
  latestUnitPriceCents: number;
  latestObservedOn: string;
  averageNormalizedPriceScaled4: bigint;
  observationCount: number;
  cheapest: boolean;
}

export interface PriceComparisonGroup {
  baseUnit: PriceBaseUnit;
  cheapestNormalizedPriceScaled4: bigint;
  stores: PriceComparisonStore[];
}

export interface PriceComparisonResult {
  productId: string;
  productName: string;
  foodGroup: PriceFoodGroup;
  from: string | null;
  to: string | null;
  groups: PriceComparisonGroup[];
}

export interface PriceProductSummary {
  productId: string;
  productName: string;
  foodGroup: PriceFoodGroup;
  latestObservedOn: string;
  latestNormalizedPriceScaled4: bigint;
  latestUnitPriceCents: number;
  latestBaseUnit: PriceBaseUnit;
  observationCount: number;
}

export interface PriceSpendingStore {
  storeId: string;
  storeName: string;
  totalCents: number;
}

export interface PriceSpendingGroup {
  group: PriceFoodGroup;
  totalCents: number;
}

export interface MonthlySpendingResult {
  month: string;
  from: string;
  to: string;
  totalCents: number;
  lineCount: number;
  byStore: PriceSpendingStore[];
  byGroup: PriceSpendingGroup[];
}

export interface PriceRangeOptions {
  from?: string | null;
  to?: string | null;
}

export interface MonthlySpendingOptions {
  month?: string | null;
  /** Instante ISO usado para resolver el mes actual en la zona del hogar. */
  now: string;
}
