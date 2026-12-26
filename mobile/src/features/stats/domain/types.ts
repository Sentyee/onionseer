import type { FoodGroup } from '@/src/features/catalog/domain/catalog';
import type { MovementType, Unit } from '@/src/features/inventory/domain/types';
import type {
  PriceBaseUnit,
  PriceFoodRecord,
  PricesLocalSnapshot,
} from '@/src/features/prices/domain/types';

/**
 * Modelo puro de las estadísticas de desperdicio, espejo de
 * `WasteStatsCalculator` del backend. Las cantidades se manejan en milésimas
 * enteras, los importes en céntimos y el precio normalizado como BigInt
 * escalado a 4 decimales; nunca se usa coma flotante para el cálculo.
 */

export const SIN_CLASIFICAR_STATS = 'SIN_CLASIFICAR' as const;
export type WasteStatsGroup = FoodGroup | typeof SIN_CLASIFICAR_STATS;

/** Orden canónico de grupos (incluye SIN_CLASIFICAR al final), igual que el backend. */
export const WASTE_GROUP_ORDER: readonly WasteStatsGroup[] = [
  'FRUTA',
  'VERDURA',
  'PROTEINA',
  'CEREAL',
  'LEGUMBRE',
  'LACTEO',
  'GRASA',
  'PLATO_PREPARADO',
  'OTROS',
  SIN_CLASIFICAR_STATS,
];

/** Orden canónico de unidades en el desglose por unidad. */
export const WASTE_UNIT_ORDER: readonly Unit[] = ['G', 'KG', 'ML', 'L', 'UNIT'];

/** Movimiento de inventario tal como lo guarda SQLite (instante ISO UTC). */
export interface WasteMovementRecord {
  id: string;
  type: MovementType;
  quantityDeltaMilli: number | null;
  itemId: string | null;
  createdAt: string;
}

/** Lote incluido aunque esté borrado lógicamente (conserva su unidad histórica). */
export interface WasteItemRecord {
  id: string;
  productId: string | null;
  unit: Unit;
}

/** Metadatos mínimos de producto para resolver nombre y grupo. */
export interface WasteProductRecord {
  id: string;
  name: string;
  catalogFoodId: string | null;
  foodGroup: FoodGroup | null;
}

/** Observación aplicable de un ticket confirmado del propio hogar. */
export interface WastePriceObservation {
  productId: string;
  observedOn: string;
  receiptLineId: string | null;
  normalizedPriceScaled4: bigint;
  baseUnit: PriceBaseUnit;
}

/** Datos de inventario y catálogo que consume el calculador puro. */
export interface WasteInventoryData {
  movements: readonly WasteMovementRecord[];
  items: readonly WasteItemRecord[];
  products: readonly WasteProductRecord[];
  catalogFoods: readonly PriceFoodRecord[];
}

export interface WasteUnitQuantity {
  unit: Unit;
  /** Cantidad consumida en milésimas de la unidad del lote. */
  consumedQuantityMilli: number;
  /** Cantidad descartada en milésimas de la unidad del lote. */
  discardedQuantityMilli: number;
}

export interface WasteEstimatedValue {
  consumedValueCents: number;
  discardedValueCents: number;
  /** Tasa de desperdicio escalada a 4 decimales (3732n = 0,3732) o null si el total es 0. */
  wasteRateScaled4: bigint | null;
  unpricedConsumedMovements: number;
  unpricedDiscardedMovements: number;
}

export interface WasteGroupBreakdown {
  group: WasteStatsGroup;
  consumedMovements: number;
  discardedMovements: number;
  consumedValueCents: number;
  discardedValueCents: number;
}

export interface WasteTopDiscarded {
  productId: string | null;
  name: string | null;
  group: WasteStatsGroup;
  unit: Unit;
  discardedQuantityMilli: number;
  estimatedValueCents: number | null;
}

export interface WasteStatsResult {
  from: string;
  to: string;
  consumedMovements: number;
  discardedMovements: number;
  byUnit: WasteUnitQuantity[];
  estimatedValue: WasteEstimatedValue;
  byGroup: WasteGroupBreakdown[];
  topDiscarded: WasteTopDiscarded[];
}

/**
 * Instantánea local de solo lectura para estadísticas: la de precios (tickets
 * CONFIRMED del hogar, líneas, tiendas, productos incluidos borrados y
 * catálogo) más los movimientos CONSUME/DISCARD y lotes del hogar.
 */
export interface StatsLocalSnapshot extends PricesLocalSnapshot {
  movements: readonly WasteMovementRecord[];
  items: readonly WasteItemRecord[];
}

export interface WasteStatsOptions {
  /** Instante ISO usado para resolver el mes actual en la zona del hogar. */
  now: string;
  /** Mes `YYYY-MM` concreto; si se omite se usa el mes natural actual. */
  month?: string | null;
  /** Rango local inclusivo explícito; si se indica, tiene prioridad sobre `month`. */
  from?: string | null;
  to?: string | null;
}
