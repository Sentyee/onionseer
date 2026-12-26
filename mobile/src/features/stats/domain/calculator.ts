import { isFoodGroup } from '@/src/features/catalog/domain/catalog';
import type { Unit } from '@/src/features/inventory/domain/types';
import { isValidPriceDate } from '@/src/features/prices/domain/calendar';
import { buildPriceObservations } from '@/src/features/prices/domain/insights';
import { divideHalfUp } from '@/src/features/prices/domain/normalization';
import {
  PRICE_BASE_UNITS,
  type PriceBaseUnit,
  type PriceFoodRecord,
  type PriceProductRecord,
} from '@/src/features/prices/domain/types';
import {
  isInstantInWasteStatsRange,
  resolveWasteStatsMonthRange,
  resolveWasteStatsRange,
} from './calendar';
import {
  SIN_CLASIFICAR_STATS,
  WASTE_GROUP_ORDER,
  WASTE_UNIT_ORDER,
  type StatsLocalSnapshot,
  type WasteEstimatedValue,
  type WasteGroupBreakdown,
  type WasteInventoryData,
  type WasteItemRecord,
  type WastePriceObservation,
  type WasteProductRecord,
  type WasteStatsGroup,
  type WasteStatsOptions,
  type WasteStatsResult,
  type WasteTopDiscarded,
  type WasteUnitQuantity,
} from './types';

/**
 * Calculador puro de estadísticas de desperdicio, espejo de
 * `WasteStatsCalculator` del backend.
 *
 * - Solo cuentan movimientos `CONSUME` y `DISCARD`; las cantidades son el
 *   valor absoluto del delta en milésimas de la unidad del lote.
 * - El grupo se resuelve catálogo → grupo del producto → `SIN_CLASIFICAR`; los
 *   platos preparados (sin producto) son `PLATO_PREPARADO`.
 * - Cada movimiento se valora con la última observación del propio hogar para
 *   el mismo producto y unidad base con `observed_on <= to` (empate: menor
 *   `receiptLineId`), redondeando el importe del movimiento con `HALF_UP` a 2
 *   decimales (céntimos) antes de sumar.
 * - La tasa de desperdicio se redondea con `HALF_UP` a 4 decimales.
 */

const THOUSAND_MILLI = 100_000n;
const GRAM_MILLI = 100_000_000n;
const RATE_SCALE = 10_000n;
const TOP_LIMIT = 5;
const ZERO = 0n;

interface ResolvedProduct {
  productId: string | null;
  name: string | null;
  group: WasteStatsGroup;
}

interface QuantityAccumulator {
  consumedMilli: bigint;
  discardedMilli: bigint;
}

interface GroupAccumulator {
  consumedMovements: number;
  discardedMovements: number;
  consumedValueCents: bigint;
  discardedValueCents: bigint;
}

interface TopAccumulator {
  resolved: ResolvedProduct;
  unit: Unit;
  quantityMilli: bigint;
  valueCents: bigint;
  priced: boolean;
}

function compareStrings(left: string, right: string): number {
  if (left < right) {
    return -1;
  }
  if (left > right) {
    return 1;
  }
  return 0;
}

function compareNullableString(left: string | null, right: string | null): number {
  if (left === null && right === null) {
    return 0;
  }
  if (left === null) {
    return 1;
  }
  if (right === null) {
    return -1;
  }
  return compareStrings(left, right);
}

function priceKey(productId: string, baseUnit: PriceBaseUnit): string {
  return `${productId}\u0000${baseUnit}`;
}

function isPriceBaseUnit(value: unknown): value is PriceBaseUnit {
  return typeof value === 'string' && (PRICE_BASE_UNITS as readonly string[]).includes(value);
}

function isUnit(value: unknown): value is Unit {
  return typeof value === 'string' && (WASTE_UNIT_ORDER as readonly string[]).includes(value);
}

function baseUnitOf(unit: Unit): PriceBaseUnit {
  switch (unit) {
    case 'G':
    case 'KG':
      return 'KG';
    case 'ML':
    case 'L':
      return 'L';
    case 'UNIT':
      return 'UNIT';
    default:
      return 'UNIT';
  }
}

function selectPrices(
  observations: readonly WastePriceObservation[] | null | undefined,
  to: string,
): Map<string, WastePriceObservation> {
  const best = new Map<string, WastePriceObservation>();
  if (observations === null || observations === undefined) {
    return best;
  }
  for (const observation of observations) {
    if (
      observation === null ||
      observation === undefined ||
      typeof observation.productId !== 'string' ||
      observation.productId.length === 0 ||
      !isPriceBaseUnit(observation.baseUnit) ||
      typeof observation.observedOn !== 'string' ||
      !isValidPriceDate(observation.observedOn) ||
      typeof observation.normalizedPriceScaled4 !== 'bigint'
    ) {
      continue;
    }
    if (observation.observedOn > to) {
      continue;
    }
    const key = priceKey(observation.productId, observation.baseUnit);
    const current = best.get(key);
    if (current === undefined || isNewerOrEarlierLine(observation, current)) {
      best.set(key, observation);
    }
  }
  return best;
}

function isNewerOrEarlierLine(
  candidate: WastePriceObservation,
  current: WastePriceObservation,
): boolean {
  if (candidate.observedOn !== current.observedOn) {
    return candidate.observedOn > current.observedOn;
  }
  return compareNullableString(candidate.receiptLineId ?? null, current.receiptLineId ?? null) < 0;
}

function movementValueCents(
  productId: string | null,
  unit: Unit,
  quantityMilli: bigint,
  bestPrices: ReadonlyMap<string, WastePriceObservation>,
): bigint | null {
  if (productId === null) {
    return null;
  }
  const price = bestPrices.get(priceKey(productId, baseUnitOf(unit)));
  if (price === undefined) {
    return null;
  }
  // quantityMilli * (normalizedPriceScaled4 / 10000) / 1000 base * 100 cents.
  // G/ML divide además entre 1000 para pasar a KG/L.
  const denominator = unit === 'G' || unit === 'ML' ? GRAM_MILLI : THOUSAND_MILLI;
  return divideHalfUp(quantityMilli * price.normalizedPriceScaled4, denominator);
}

function resolveProduct(
  item: WasteItemRecord,
  products: ReadonlyMap<string, WasteProductRecord>,
  catalogGroups: ReadonlyMap<string, string>,
): ResolvedProduct {
  if (item.productId === null) {
    return { productId: null, name: null, group: 'PLATO_PREPARADO' };
  }
  const product = products.get(item.productId);
  if (product === undefined) {
    return { productId: null, name: null, group: SIN_CLASIFICAR_STATS };
  }
  let group: WasteStatsGroup | null = null;
  if (product.catalogFoodId !== null) {
    const catalogGroup = catalogGroups.get(product.catalogFoodId);
    if (isFoodGroup(catalogGroup)) {
      group = catalogGroup;
    }
  }
  if (group === null) {
    group = isFoodGroup(product.foodGroup) ? product.foodGroup : SIN_CLASIFICAR_STATS;
  }
  return { productId: product.id, name: product.name, group };
}

function groupOrder(group: WasteStatsGroup): number {
  const index = WASTE_GROUP_ORDER.indexOf(group);
  return index >= 0 ? index : WASTE_GROUP_ORDER.length;
}

function compareTop(left: TopAccumulator, right: TopAccumulator): number {
  if (left.priced !== right.priced) {
    return left.priced ? -1 : 1;
  }
  if (left.priced) {
    if (left.valueCents !== right.valueCents) {
      return left.valueCents > right.valueCents ? -1 : 1;
    }
  } else if (left.quantityMilli !== right.quantityMilli) {
    return left.quantityMilli > right.quantityMilli ? -1 : 1;
  }
  const byGroup = groupOrder(left.resolved.group) - groupOrder(right.resolved.group);
  if (byGroup !== 0) {
    return byGroup;
  }
  const byName = compareNullableString(left.resolved.name, right.resolved.name);
  if (byName !== 0) {
    return byName;
  }
  const byProduct = compareNullableString(left.resolved.productId, right.resolved.productId);
  if (byProduct !== 0) {
    return byProduct;
  }
  return WASTE_UNIT_ORDER.indexOf(left.unit) - WASTE_UNIT_ORDER.indexOf(right.unit);
}

function emptyResult(from: string, to: string): WasteStatsResult {
  return {
    from,
    to,
    consumedMovements: 0,
    discardedMovements: 0,
    byUnit: [],
    estimatedValue: {
      consumedValueCents: 0,
      discardedValueCents: 0,
      wasteRateScaled4: null,
      unpricedConsumedMovements: 0,
      unpricedDiscardedMovements: 0,
    },
    byGroup: [],
    topDiscarded: [],
  };
}

/**
 * Cálculo puro equivalente a `WasteStatsCalculator.calculate`: recibe el rango
 * ya resuelto, los movimientos ya dentro del periodo y las observaciones.
 */
export function calculateWasteStats(
  from: string,
  to: string,
  inventory: WasteInventoryData | null | undefined,
  observations: readonly WastePriceObservation[] | null | undefined,
): WasteStatsResult {
  if (inventory === null || inventory === undefined) {
    return emptyResult(from, to);
  }
  const products = new Map<string, WasteProductRecord>();
  for (const product of inventory.products ?? []) {
    if (product !== null && product !== undefined && typeof product.id === 'string') {
      products.set(product.id, product);
    }
  }
  const items = new Map<string, WasteItemRecord>();
  for (const item of inventory.items ?? []) {
    if (item !== null && item !== undefined && typeof item.id === 'string') {
      items.set(item.id, item);
    }
  }
  const catalogGroups = new Map<string, string>();
  for (const food of inventory.catalogFoods ?? []) {
    if (
      food !== null &&
      food !== undefined &&
      typeof food.id === 'string' &&
      typeof food.foodGroup === 'string'
    ) {
      catalogGroups.set(food.id, food.foodGroup);
    }
  }

  const bestPrices = selectPrices(observations, to);

  let consumedMovements = 0;
  let discardedMovements = 0;
  let unpricedConsumedMovements = 0;
  let unpricedDiscardedMovements = 0;
  let consumedValueCents = ZERO;
  let discardedValueCents = ZERO;

  const byUnit = new Map<Unit, QuantityAccumulator>();
  const byGroup = new Map<WasteStatsGroup, GroupAccumulator>();
  const topDiscarded = new Map<string | null, Map<Unit, TopAccumulator>>();

  for (const movement of inventory.movements ?? []) {
    if (
      movement === null ||
      movement === undefined ||
      movement.type === null ||
      movement.type === undefined ||
      typeof movement.quantityDeltaMilli !== 'number' ||
      !Number.isSafeInteger(movement.quantityDeltaMilli)
    ) {
      continue;
    }
    if (movement.type !== 'CONSUME' && movement.type !== 'DISCARD') {
      continue;
    }
    const item = movement.itemId === null ? undefined : items.get(movement.itemId);
    if (item === undefined || item === null || !isUnit(item.unit)) {
      continue;
    }

    const consumed = movement.type === 'CONSUME';
    const unit = item.unit;
    const quantityMilli = BigInt(Math.abs(movement.quantityDeltaMilli));
    const resolved = resolveProduct(item, products, catalogGroups);

    let unitAccumulator = byUnit.get(unit);
    if (unitAccumulator === undefined) {
      unitAccumulator = { consumedMilli: ZERO, discardedMilli: ZERO };
      byUnit.set(unit, unitAccumulator);
    }
    if (consumed) {
      unitAccumulator.consumedMilli += quantityMilli;
    } else {
      unitAccumulator.discardedMilli += quantityMilli;
    }

    let groupAccumulator = byGroup.get(resolved.group);
    if (groupAccumulator === undefined) {
      groupAccumulator = {
        consumedMovements: 0,
        discardedMovements: 0,
        consumedValueCents: ZERO,
        discardedValueCents: ZERO,
      };
      byGroup.set(resolved.group, groupAccumulator);
    }
    if (consumed) {
      groupAccumulator.consumedMovements += 1;
      consumedMovements += 1;
    } else {
      groupAccumulator.discardedMovements += 1;
      discardedMovements += 1;
    }

    const valueCents = movementValueCents(resolved.productId, unit, quantityMilli, bestPrices);
    if (valueCents !== null) {
      if (consumed) {
        consumedValueCents += valueCents;
        groupAccumulator.consumedValueCents += valueCents;
      } else {
        discardedValueCents += valueCents;
        groupAccumulator.discardedValueCents += valueCents;
      }
    } else if (consumed) {
      unpricedConsumedMovements += 1;
    } else {
      unpricedDiscardedMovements += 1;
    }

    if (!consumed) {
      let byUnitTop = topDiscarded.get(resolved.productId);
      if (byUnitTop === undefined) {
        byUnitTop = new Map();
        topDiscarded.set(resolved.productId, byUnitTop);
      }
      let topAccumulator = byUnitTop.get(unit);
      if (topAccumulator === undefined) {
        topAccumulator = {
          resolved,
          unit,
          quantityMilli: ZERO,
          valueCents: ZERO,
          priced: false,
        };
        byUnitTop.set(unit, topAccumulator);
      }
      topAccumulator.quantityMilli += quantityMilli;
      if (valueCents !== null) {
        topAccumulator.valueCents += valueCents;
        topAccumulator.priced = true;
      }
    }
  }

  const units: WasteUnitQuantity[] = [];
  for (const unit of WASTE_UNIT_ORDER) {
    const accumulator = byUnit.get(unit);
    if (accumulator !== undefined) {
      units.push({
        unit,
        consumedQuantityMilli: Number(accumulator.consumedMilli),
        discardedQuantityMilli: Number(accumulator.discardedMilli),
      });
    }
  }

  const groups: WasteGroupBreakdown[] = [...byGroup.entries()]
    .sort(([leftGroup], [rightGroup]) => groupOrder(leftGroup) - groupOrder(rightGroup))
    .map(([group, accumulator]) => ({
      group,
      consumedMovements: accumulator.consumedMovements,
      discardedMovements: accumulator.discardedMovements,
      consumedValueCents: Number(accumulator.consumedValueCents),
      discardedValueCents: Number(accumulator.discardedValueCents),
    }));

  const topAccumulators: TopAccumulator[] = [];
  for (const byUnitTop of topDiscarded.values()) {
    for (const accumulator of byUnitTop.values()) {
      topAccumulators.push(accumulator);
    }
  }
  topAccumulators.sort(compareTop);
  const top: WasteTopDiscarded[] = topAccumulators.slice(0, TOP_LIMIT).map((accumulator) => ({
    productId: accumulator.resolved.productId,
    name: accumulator.resolved.name,
    group: accumulator.resolved.group,
    unit: accumulator.unit,
    discardedQuantityMilli: Number(accumulator.quantityMilli),
    estimatedValueCents: accumulator.priced ? Number(accumulator.valueCents) : null,
  }));

  const totalValueCents = consumedValueCents + discardedValueCents;
  const wasteRateScaled4 =
    totalValueCents === ZERO
      ? null
      : divideHalfUp(discardedValueCents * RATE_SCALE, totalValueCents);

  const estimatedValue: WasteEstimatedValue = {
    consumedValueCents: Number(consumedValueCents),
    discardedValueCents: Number(discardedValueCents),
    wasteRateScaled4,
    unpricedConsumedMovements,
    unpricedDiscardedMovements,
  };

  return {
    from,
    to,
    consumedMovements,
    discardedMovements,
    byUnit: units,
    estimatedValue,
    byGroup: groups,
    topDiscarded: top,
  };
}

function resolveSnapshotRange(
  snapshot: StatsLocalSnapshot,
  options: WasteStatsOptions,
): { from: string; to: string } {
  const hasFrom =
    options.from !== null && options.from !== undefined && options.from.trim().length > 0;
  const hasTo = options.to !== null && options.to !== undefined && options.to.trim().length > 0;
  if (hasFrom || hasTo) {
    return resolveWasteStatsRange(options.from, options.to, options.now, snapshot.timezone);
  }
  return resolveWasteStatsMonthRange(options.month, options.now, snapshot.timezone);
}

/**
 * Cálculo completo desde la instantánea local: resuelve el periodo (mes o
 * rango local en la zona del hogar), filtra movimientos CONSUME/DISCARD del
 * hogar activo, construye las observaciones de precios con las funciones puras
 * de `features/prices` y delega en `calculateWasteStats`.
 */
export function computeWasteStats(
  snapshot: StatsLocalSnapshot,
  options: WasteStatsOptions,
): WasteStatsResult {
  const range = resolveSnapshotRange(snapshot, options);
  const timezone = snapshot.timezone;
  const movements = (snapshot.movements ?? []).filter(
    (movement) =>
      movement !== null &&
      movement !== undefined &&
      (movement.type === 'CONSUME' || movement.type === 'DISCARD') &&
      isInstantInWasteStatsRange(movement.createdAt, range.from, range.to, timezone),
  );
  const productFilter = (product: PriceProductRecord) =>
    product.householdId === snapshot.householdId;
  const foods: PriceFoodRecord[] = [...(snapshot.foods ?? [])];
  const inventory: WasteInventoryData = {
    movements,
    items: snapshot.items ?? [],
    products: (snapshot.products ?? []).filter(productFilter),
    catalogFoods: foods,
  };
  const observations = buildPriceObservations({
    ...snapshot,
    products: (snapshot.products ?? []).filter(productFilter),
    foods,
  });
  return calculateWasteStats(range.from, range.to, inventory, observations);
}
