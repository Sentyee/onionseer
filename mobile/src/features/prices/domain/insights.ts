import { isFoodGroup, normalizeSearchText } from '@/src/features/catalog/domain/catalog';
import {
  isValidPriceDate,
  priceMonthBounds,
  resolvePriceMonth,
  resolvePriceRange,
} from './calendar';
import { normalizePriceLine } from './normalization';
import {
  PRICE_BASE_UNITS,
  PRICE_GROUP_ORDER,
  SIN_CLASIFICAR,
  type MonthlySpendingOptions,
  type MonthlySpendingResult,
  type PriceBaseUnit,
  type PriceComparisonGroup,
  type PriceComparisonResult,
  type PriceComparisonStore,
  type PriceFoodGroup,
  type PriceFoodRecord,
  type PriceHistoryResult,
  type PriceObservation,
  type PriceProductInfo,
  type PriceProductRecord,
  type PriceProductSummary,
  type PriceRangeOptions,
  type PriceReceiptRecord,
  type PriceSpendingGroup,
  type PriceSpendingStore,
  type PricesLocalSnapshot,
} from './types';

/**
 * Motor puro de historial, comparador por tienda y gasto mensual, espejo de
 * `PriceInsightsCalculator` del backend. Solo observa tickets confirmados del
 * hogar; no consulta red ni escribe SQLite.
 */

const ZERO = 0n;

/**
 * Orden equivalente a `UUID.compareTo` de Java, usado por el backend para
 * desempatar `receiptLineId`/`storeId` (dos longs con signo). Para valores que
 * no son UUID se cae a comparación lexicográfica.
 */
export function comparePriceIds(left: string, right: string): number {
  const leftLongs = parseUuidLongs(left);
  const rightLongs = parseUuidLongs(right);
  if (leftLongs && rightLongs) {
    for (let index = 0; index < 2; index += 1) {
      const a = leftLongs[index];
      const b = rightLongs[index];
      if (a < b) {
        return -1;
      }
      if (a > b) {
        return 1;
      }
    }
    return 0;
  }
  if (left < right) {
    return -1;
  }
  if (left > right) {
    return 1;
  }
  return 0;
}

function parseUuidLongs(value: string): [bigint, bigint] | null {
  const compact = value.replace(/-/g, '');
  if (!/^[0-9a-fA-F]{32}$/.test(compact)) {
    return null;
  }
  const toSigned = (hex: string): bigint => {
    const unsigned = BigInt(`0x${hex}`);
    return unsigned >= 1n << 63n ? unsigned - (1n << 64n) : unsigned;
  };
  return [toSigned(compact.slice(0, 16)), toSigned(compact.slice(16))];
}

function divideScaled4HalfUp(sum: bigint, count: number): bigint {
  const denominator = BigInt(count);
  let quotient = sum / denominator;
  const remainder = sum % denominator;
  if (remainder * 2n >= denominator) {
    quotient += 1n;
  }
  return quotient;
}

function buildHouseholdMaps(snapshot: PricesLocalSnapshot) {
  const receipts = new Map<string, PriceReceiptRecord>();
  for (const receipt of snapshot.receipts) {
    if (receipt.householdId === snapshot.householdId && receipt.localStatus === 'CONFIRMED') {
      receipts.set(receipt.id, receipt);
    }
  }
  const storeNames = new Map<string, string>();
  for (const store of snapshot.stores) {
    if (store.householdId === snapshot.householdId) {
      storeNames.set(store.id, store.name);
    }
  }
  const products = new Map<string, PriceProductRecord>();
  for (const product of snapshot.products) {
    if (product.householdId === snapshot.householdId) {
      products.set(product.id, product);
    }
  }
  const foods = new Map<string, PriceFoodRecord>();
  for (const food of snapshot.foods) {
    foods.set(food.id, food);
  }
  return { receipts, storeNames, products, foods };
}

export function resolveProductFoodGroup(
  product: PriceProductRecord | null | undefined,
  foods: ReadonlyMap<string, PriceFoodRecord>,
): PriceFoodGroup {
  if (product && product.catalogFoodId !== null) {
    const food = foods.get(product.catalogFoodId);
    if (food && isFoodGroup(food.foodGroup)) {
      return food.foodGroup;
    }
  }
  if (product && product.foodGroup !== null && isFoodGroup(product.foodGroup)) {
    return product.foodGroup;
  }
  return SIN_CLASIFICAR;
}

export function resolvePriceProductInfo(
  snapshot: PricesLocalSnapshot,
  productId: string,
): PriceProductInfo | null {
  const { products, foods } = buildHouseholdMaps(snapshot);
  const product = products.get(productId);
  if (!product) {
    return null;
  }
  return {
    productId: product.id,
    productName: product.name,
    foodGroup: resolveProductFoodGroup(product, foods),
  };
}

/**
 * Construye una observación por cada línea de ticket confirmado. Omite de
 * forma defensiva líneas sin tienda, fecha válida o producto.
 */
export function buildPriceObservations(snapshot: PricesLocalSnapshot): PriceObservation[] {
  const { receipts, storeNames } = buildHouseholdMaps(snapshot);
  const observations: PriceObservation[] = [];

  for (const line of snapshot.receiptLines) {
    const receipt = receipts.get(line.receiptId);
    if (!receipt) {
      continue;
    }
    if (receipt.storeId === null || receipt.purchasedAt === null) {
      continue;
    }
    const observedOn = receipt.purchasedAt.trim();
    if (!isValidPriceDate(observedOn)) {
      continue;
    }
    const productId = line.matchedProductId ?? line.newProductId;
    if (productId === null || productId.length === 0) {
      continue;
    }
    const normalized = normalizePriceLine({
      quantityMilli: line.quantityMilli,
      unit: line.unit,
      totalPriceCents: line.totalPriceCents,
      unitPriceCents: line.unitPriceCents,
    });
    observations.push({
      receiptLineId: line.id,
      productId,
      storeId: receipt.storeId,
      storeName: storeNames.get(receipt.storeId) ?? receipt.storeName ?? '',
      observedOn,
      totalPriceCents: line.totalPriceCents,
      unitPriceCents: normalized.unitPriceCents,
      normalizedPriceScaled4: normalized.normalizedPriceScaled4,
      baseUnit: normalized.baseUnit,
    });
  }

  return observations.sort((left, right) =>
    comparePriceIds(left.receiptLineId, right.receiptLineId),
  );
}

function filterObservationsForProduct(
  observations: readonly PriceObservation[],
  productId: string,
  from: string | null,
  to: string | null,
): PriceObservation[] {
  return observations.filter((observation) => {
    if (observation.productId !== productId) {
      return false;
    }
    if (from !== null && observation.observedOn < from) {
      return false;
    }
    if (to !== null && observation.observedOn > to) {
      return false;
    }
    return true;
  });
}

/**
 * Productos del hogar con al menos una observación confirmada. La fecha y el
 * precio "último" siguen el mismo desempate que el comparador. Orden
 * alfabético por nombre normalizado y, en empate, por id.
 */
export function listPricedProducts(snapshot: PricesLocalSnapshot): PriceProductSummary[] {
  const { products, foods } = buildHouseholdMaps(snapshot);
  const observations = buildPriceObservations(snapshot);
  const grouped = new Map<string, PriceObservation[]>();
  for (const observation of observations) {
    const list = grouped.get(observation.productId);
    if (list) {
      list.push(observation);
    } else {
      grouped.set(observation.productId, [observation]);
    }
  }

  const summaries: PriceProductSummary[] = [];
  for (const [productId, productObservations] of grouped) {
    const product = products.get(productId);
    if (!product) {
      continue;
    }
    let latest = productObservations[0];
    for (const observation of productObservations) {
      if (
        observation.observedOn > latest.observedOn ||
        (observation.observedOn === latest.observedOn &&
          comparePriceIds(observation.receiptLineId, latest.receiptLineId) < 0)
      ) {
        latest = observation;
      }
    }
    summaries.push({
      productId,
      productName: product.name,
      foodGroup: resolveProductFoodGroup(product, foods),
      latestObservedOn: latest.observedOn,
      latestNormalizedPriceScaled4: latest.normalizedPriceScaled4,
      latestUnitPriceCents: latest.unitPriceCents,
      latestBaseUnit: latest.baseUnit,
      observationCount: productObservations.length,
    });
  }

  return summaries.sort((left, right) => {
    const leftName = normalizeSearchText(left.productName);
    const rightName = normalizeSearchText(right.productName);
    if (leftName !== rightName) {
      return leftName < rightName ? -1 : 1;
    }
    return comparePriceIds(left.productId, right.productId);
  });
}

/** Filtra la lista de productos con precios por nombre normalizado (es/en). */
export function filterPricedProducts(
  products: readonly PriceProductSummary[],
  query: string,
): PriceProductSummary[] {
  const needle = normalizeSearchText(query);
  if (needle.length === 0) {
    return [...products];
  }
  return products.filter((product) => normalizeSearchText(product.productName).includes(needle));
}

export function computePriceHistory(
  snapshot: PricesLocalSnapshot,
  productId: string,
  options: PriceRangeOptions = {},
): PriceHistoryResult | null {
  const range = resolvePriceRange(options.from, options.to);
  const productInfo = resolvePriceProductInfo(snapshot, productId);
  if (!productInfo) {
    return null;
  }
  const observations = filterObservationsForProduct(
    buildPriceObservations(snapshot),
    productId,
    range.from,
    range.to,
  ).sort((left, right) => {
    if (left.observedOn !== right.observedOn) {
      return left.observedOn < right.observedOn ? 1 : -1;
    }
    return comparePriceIds(left.receiptLineId, right.receiptLineId);
  });

  return {
    productId: productInfo.productId,
    productName: productInfo.productName,
    foodGroup: productInfo.foodGroup,
    from: range.from,
    to: range.to,
    observations: observations.map((observation) => ({
      receiptLineId: observation.receiptLineId,
      storeId: observation.storeId,
      storeName: observation.storeName,
      observedOn: observation.observedOn,
      unitPriceCents: observation.unitPriceCents,
      normalizedPriceScaled4: observation.normalizedPriceScaled4,
      baseUnit: observation.baseUnit,
    })),
  };
}

export function computePriceComparison(
  snapshot: PricesLocalSnapshot,
  productId: string,
  options: PriceRangeOptions = {},
): PriceComparisonResult | null {
  const range = resolvePriceRange(options.from, options.to);
  const productInfo = resolvePriceProductInfo(snapshot, productId);
  if (!productInfo) {
    return null;
  }
  const observations = filterObservationsForProduct(
    buildPriceObservations(snapshot),
    productId,
    range.from,
    range.to,
  );

  const byBaseUnit = new Map<PriceBaseUnit, Map<string, PriceObservation[]>>();
  for (const observation of observations) {
    let byStore = byBaseUnit.get(observation.baseUnit);
    if (!byStore) {
      byStore = new Map();
      byBaseUnit.set(observation.baseUnit, byStore);
    }
    const storeObservations = byStore.get(observation.storeId);
    if (storeObservations) {
      storeObservations.push(observation);
    } else {
      byStore.set(observation.storeId, [observation]);
    }
  }

  const groups: PriceComparisonGroup[] = [];
  for (const baseUnit of PRICE_BASE_UNITS) {
    const byStore = byBaseUnit.get(baseUnit);
    if (!byStore || byStore.size === 0) {
      continue;
    }
    const stores: PriceComparisonStore[] = [];
    for (const [storeId, storeObservations] of byStore) {
      let latestDate = '';
      for (const observation of storeObservations) {
        if (observation.observedOn > latestDate) {
          latestDate = observation.observedOn;
        }
      }
      let latest: PriceObservation | null = null;
      let sum = ZERO;
      for (const observation of storeObservations) {
        sum += observation.normalizedPriceScaled4;
        if (observation.observedOn !== latestDate) {
          continue;
        }
        if (
          latest === null ||
          comparePriceIds(observation.receiptLineId, latest.receiptLineId) < 0
        ) {
          latest = observation;
        }
      }
      if (latest === null) {
        continue;
      }
      stores.push({
        storeId,
        storeName: latest.storeName,
        latestNormalizedPriceScaled4: latest.normalizedPriceScaled4,
        latestUnitPriceCents: latest.unitPriceCents,
        latestObservedOn: latest.observedOn,
        averageNormalizedPriceScaled4: divideScaled4HalfUp(sum, storeObservations.length),
        observationCount: storeObservations.length,
        cheapest: false,
      });
    }
    if (stores.length === 0) {
      continue;
    }
    let cheapestPrice = stores[0].latestNormalizedPriceScaled4;
    for (const store of stores) {
      if (store.latestNormalizedPriceScaled4 < cheapestPrice) {
        cheapestPrice = store.latestNormalizedPriceScaled4;
      }
    }
    for (const store of stores) {
      store.cheapest = store.latestNormalizedPriceScaled4 === cheapestPrice;
    }
    stores.sort((left, right) => {
      if (left.latestNormalizedPriceScaled4 !== right.latestNormalizedPriceScaled4) {
        return left.latestNormalizedPriceScaled4 < right.latestNormalizedPriceScaled4 ? -1 : 1;
      }
      if (left.averageNormalizedPriceScaled4 !== right.averageNormalizedPriceScaled4) {
        return left.averageNormalizedPriceScaled4 < right.averageNormalizedPriceScaled4 ? -1 : 1;
      }
      return comparePriceIds(left.storeId, right.storeId);
    });
    groups.push({
      baseUnit,
      cheapestNormalizedPriceScaled4: cheapestPrice,
      stores,
    });
  }

  return {
    productId: productInfo.productId,
    productName: productInfo.productName,
    foodGroup: productInfo.foodGroup,
    from: range.from,
    to: range.to,
    groups,
  };
}

function groupOrder(group: PriceFoodGroup): number {
  const index = PRICE_GROUP_ORDER.indexOf(group);
  return index >= 0 ? index : PRICE_GROUP_ORDER.length;
}

export function computeMonthlySpending(
  snapshot: PricesLocalSnapshot,
  options: MonthlySpendingOptions,
): MonthlySpendingResult {
  const month = resolvePriceMonth(options.month, options.now, snapshot.timezone);
  const { from, to } = priceMonthBounds(month);
  const { products, foods } = buildHouseholdMaps(snapshot);
  const observations = buildPriceObservations(snapshot).filter(
    (observation) => observation.observedOn >= from && observation.observedOn <= to,
  );

  let totalCents = 0;
  const storeTotals = new Map<string, { storeName: string; totalCents: number }>();
  const groupTotals = new Map<PriceFoodGroup, number>();

  for (const observation of observations) {
    totalCents += observation.totalPriceCents;

    const existingStore = storeTotals.get(observation.storeId);
    if (existingStore) {
      existingStore.totalCents += observation.totalPriceCents;
      if (existingStore.storeName.length === 0 && observation.storeName.length > 0) {
        existingStore.storeName = observation.storeName;
      }
    } else {
      storeTotals.set(observation.storeId, {
        storeName: observation.storeName,
        totalCents: observation.totalPriceCents,
      });
    }

    const product = products.get(observation.productId) ?? null;
    const group = resolveProductFoodGroup(product, foods);
    groupTotals.set(group, (groupTotals.get(group) ?? 0) + observation.totalPriceCents);
  }

  const byStore: PriceSpendingStore[] = [...storeTotals.entries()]
    .filter(([, value]) => value.totalCents > 0)
    .map(([storeId, value]) => ({
      storeId,
      storeName: value.storeName,
      totalCents: value.totalCents,
    }))
    .sort((left, right) => {
      if (left.totalCents !== right.totalCents) {
        return right.totalCents - left.totalCents;
      }
      return comparePriceIds(left.storeId, right.storeId);
    });

  const byGroup: PriceSpendingGroup[] = [...groupTotals.entries()]
    .filter(([, value]) => value > 0)
    .map(([group, value]) => ({ group, totalCents: value }))
    .sort((left, right) => {
      const orderDifference = groupOrder(left.group) - groupOrder(right.group);
      if (orderDifference !== 0) {
        return orderDifference;
      }
      return left.group < right.group ? -1 : left.group > right.group ? 1 : 0;
    });

  return {
    month,
    from,
    to,
    totalCents,
    lineCount: observations.length,
    byStore,
    byGroup,
  };
}
