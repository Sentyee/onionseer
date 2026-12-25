import {
  SHOPPING_SOURCES as SCHEMA_SOURCES,
  SHOPPING_STATUSES as SCHEMA_STATUSES,
} from '@/src/core/database/schema';
import type { FoodCatalogEntry, ShelfLifeRule } from '@/src/features/catalog/domain/catalog';
import { InventoryError } from '@/src/features/inventory/domain/errors';
import type {
  InventoryContext,
  InventoryItem,
  Product,
} from '@/src/features/inventory/domain/types';
import {
  consumeItem,
  createItem,
  createProduct,
  deleteItem,
  deleteProduct,
  discardItem,
  moveItem,
  openItem,
  updateItem,
  updateProduct,
} from '@/src/features/inventory/domain/useCases';
import {
  addDietSuggestionToShoppingList,
  findPendingShoppingItemForDietSuggestion,
} from '@/src/features/shopping/domain/dietSuggestions';
import { ShoppingError } from '@/src/features/shopping/domain/errors';
import { planAutoPriorityRecalculation } from '@/src/features/shopping/domain/recalculation';
import {
  SHOPPING_SOURCES,
  SHOPPING_STATUSES,
  type ShoppingItem,
} from '@/src/features/shopping/domain/types';
import {
  buyShoppingItem,
  createManualShoppingItem,
  deleteShoppingItem,
  listPendingShoppingItems,
  refreshShoppingList,
  updateManualShoppingItem,
} from '@/src/features/shopping/domain/useCases';
import { MemoryInventoryStore, createTestContext } from '../test-utils/memoryInventoryStore';

const HOUSEHOLD = '11111111-1111-4111-8111-111111111111';
const OTHER_HOUSEHOLD = '22222222-2222-4222-8222-222222222222';

function productSeed(overrides: Partial<Product> = {}): Product {
  return {
    id: 'p1',
    householdId: HOUSEHOLD,
    catalogFoodId: null,
    name: 'Leche',
    barcode: null,
    foodGroup: null,
    defaultUnit: 'L',
    isPriority: false,
    minQuantityMilli: null,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-01-01T10:00:00.000Z',
    deletedAt: null,
    syncStatus: 'SYNCED',
    localRevision: 0,
    rejectedReason: null,
    everSynced: true,
    ...overrides,
  };
}

function itemSeed(overrides: Partial<InventoryItem> = {}): InventoryItem {
  return {
    id: 'i1',
    householdId: HOUSEHOLD,
    productId: 'p1',
    kind: 'INGREDIENT',
    quantityMilli: 1000,
    unit: 'L',
    location: 'FRIDGE',
    state: 'SEALED',
    purchasedOn: null,
    printedExpiry: null,
    locationSince: '2026-01-02T10:00:00.000Z',
    openedAt: null,
    thawedAt: null,
    expiresOn: null,
    expirySource: null,
    recipeRef: null,
    portions: null,
    createdAt: '2026-01-02T10:00:00.000Z',
    updatedAt: '2026-01-02T10:00:00.000Z',
    deletedAt: null,
    syncStatus: 'SYNCED',
    localRevision: 0,
    rejectedReason: null,
    everSynced: true,
    ...overrides,
  };
}

function shoppingSeed(overrides: Partial<ShoppingItem> = {}): ShoppingItem {
  return {
    id: 's1',
    householdId: HOUSEHOLD,
    productId: 'p1',
    name: 'Leche',
    quantityMilli: 1000,
    unit: 'L',
    source: 'AUTO_PRIORITY',
    status: 'PENDING',
    addedBy: null,
    boughtBy: null,
    boughtAt: null,
    createdAt: '2026-01-03T10:00:00.000Z',
    updatedAt: '2026-01-03T10:00:00.000Z',
    deletedAt: null,
    syncStatus: 'SYNCED',
    localRevision: 0,
    rejectedReason: null,
    everSynced: true,
    ...overrides,
  };
}

const FOOD_YOGUR: FoodCatalogEntry = {
  id: 'food-yogur',
  nameEs: 'Yogur',
  nameEn: 'Yogurt',
  foodGroup: 'LACTEO',
  defaultUnit: 'UNIT',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const RULE_YOGUR_PANTRY: ShelfLifeRule = {
  id: 'rule-yogur-pantry',
  foodId: FOOD_YOGUR.id,
  foodGroup: null,
  location: 'PANTRY',
  state: 'SEALED',
  days: 30,
  notesEs: null,
  notesEn: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function catalogWithYogur(): NonNullable<InventoryContext['catalog']> {
  return {
    getFood: (id) => (id === FOOD_YOGUR.id ? FOOD_YOGUR : null),
    listRules: () => [RULE_YOGUR_PANTRY],
  };
}

describe('dominio de la lista de la compra y recálculo automático', () => {
  let store: MemoryInventoryStore;
  let context: ReturnType<typeof createTestContext>;

  beforeEach(() => {
    store = new MemoryInventoryStore();
    store.addHousehold(HOUSEHOLD);
    store.addHousehold(OTHER_HOUSEHOLD);
    context = createTestContext();
  });

  it('los enums de dominio coinciden con el esquema SQLite', () => {
    expect([...SHOPPING_SOURCES]).toEqual([...SCHEMA_SOURCES]);
    expect([...SHOPPING_STATUSES]).toEqual([...SCHEMA_STATUSES]);
  });

  it('calcula stock por unidad exacta en todas las ubicaciones y solo con lotes activos', () => {
    const product = productSeed({ isPriority: true, minQuantityMilli: 2000 });
    const plan = planAutoPriorityRecalculation({
      householdId: HOUSEHOLD,
      products: [product],
      items: [
        itemSeed({ id: 'i1', location: 'FRIDGE', quantityMilli: 500, unit: 'L' }),
        itemSeed({ id: 'i2', location: 'PANTRY', quantityMilli: 500, unit: 'L' }),
        itemSeed({ id: 'i3', location: 'PANTRY', quantityMilli: 900, unit: 'KG' }),
        itemSeed({
          id: 'i4',
          location: 'FREEZER',
          quantityMilli: 2000,
          unit: 'L',
          deletedAt: '2026-02-01T00:00:00.000Z',
        }),
        itemSeed({ id: 'i5', quantityMilli: 2000, unit: 'L', kind: 'PREPARED_DISH' }),
      ],
      shoppingItems: [],
      now: '2026-06-15T10:00:00.000Z',
      newId: () => 'auto-new',
    });

    expect(plan.hardDeletes).toEqual([]);
    expect(plan.upserts).toEqual([
      expect.objectContaining({
        id: 'auto-new',
        householdId: HOUSEHOLD,
        productId: 'p1',
        name: 'Leche',
        quantityMilli: 1000,
        unit: 'L',
        source: 'AUTO_PRIORITY',
        status: 'PENDING',
        syncStatus: 'PENDING_UPSERT',
        localRevision: 1,
        everSynced: false,
      }),
    ]);
  });

  it('respeta el manual, conserva el UUID del automático y solo lo toca si cambia', () => {
    const product = productSeed({ isPriority: true, minQuantityMilli: 2000 });
    const existingAuto = shoppingSeed({ id: 'auto1', quantityMilli: 2000 });
    const manual = shoppingSeed({
      id: 'manual1',
      source: 'MANUAL',
      productId: 'p1',
      quantityMilli: 500,
    });

    const unchanged = planAutoPriorityRecalculation({
      householdId: HOUSEHOLD,
      products: [product],
      items: [],
      shoppingItems: [existingAuto],
      now: '2026-06-15T10:00:00.000Z',
      newId: () => 'unused',
    });
    expect(unchanged).toEqual({ upserts: [], hardDeletes: [] });

    const updated = planAutoPriorityRecalculation({
      householdId: HOUSEHOLD,
      products: [product],
      items: [itemSeed({ quantityMilli: 400 })],
      shoppingItems: [existingAuto],
      now: '2026-06-16T10:00:00.000Z',
      newId: () => 'unused',
    });
    expect(updated.upserts).toEqual([
      expect.objectContaining({
        id: 'auto1',
        quantityMilli: 1600,
        updatedAt: '2026-06-16T10:00:00.000Z',
        syncStatus: 'PENDING_UPSERT',
        localRevision: 1,
      }),
    ]);

    const manualWins = planAutoPriorityRecalculation({
      householdId: HOUSEHOLD,
      products: [product],
      items: [],
      shoppingItems: [manual, existingAuto],
      now: '2026-06-16T10:00:00.000Z',
      newId: () => 'unused',
    });
    expect(manualWins.hardDeletes).toEqual([]);
    expect(manualWins.upserts).toEqual([
      expect.objectContaining({
        id: 'auto1',
        deletedAt: '2026-06-16T10:00:00.000Z',
        syncStatus: 'PENDING_DELETE',
      }),
    ]);
  });

  it('los automáticos que sobran se borran lógico si se sincronizaron y físico si no', () => {
    const product = productSeed({ isPriority: false });
    const syncedAuto = shoppingSeed({ id: 'auto-synced', everSynced: true });
    const localAuto = shoppingSeed({ id: 'auto-local', everSynced: false });

    const plan = planAutoPriorityRecalculation({
      householdId: HOUSEHOLD,
      products: [product],
      items: [],
      shoppingItems: [syncedAuto, localAuto],
      now: '2026-06-15T10:00:00.000Z',
      newId: () => 'unused',
    });
    expect(plan.hardDeletes).toEqual(['auto-local']);
    expect(plan.upserts).toEqual([
      expect.objectContaining({
        id: 'auto-synced',
        syncStatus: 'PENDING_DELETE',
        deletedAt: '2026-06-15T10:00:00.000Z',
      }),
    ]);
  });

  it('crear, consumir, descartar y borrar lotes recalculan en la misma transacción', () => {
    store.products.set('p1', productSeed({ isPriority: true, minQuantityMilli: 2000 }));

    const created = createItem(store, context, HOUSEHOLD, 'FRIDGE', {
      kind: 'INGREDIENT',
      productId: 'p1',
      newProduct: null,
      quantityMilli: 1500,
      unit: 'L',
      state: 'SEALED',
      purchasedOn: null,
      printedExpiry: null,
      expiresOn: null,
      recipeRef: null,
      portions: null,
    });
    expect(listPendingShoppingItems(store, HOUSEHOLD)).toHaveLength(1);
    const auto = listPendingShoppingItems(store, HOUSEHOLD)[0];
    expect(auto).toMatchObject({
      productId: 'p1',
      quantityMilli: 500,
      source: 'AUTO_PRIORITY',
      everSynced: false,
      syncStatus: 'PENDING_UPSERT',
    });

    consumeItem(store, context, HOUSEHOLD, created.item.id, 500);
    const afterConsume = store.getShoppingItem(HOUSEHOLD, auto.id);
    expect(afterConsume).toMatchObject({
      id: auto.id,
      quantityMilli: 1000,
      localRevision: 2,
      syncStatus: 'PENDING_UPSERT',
    });

    discardItem(store, context, HOUSEHOLD, created.item.id, 400, 'Malo');
    expect(store.getShoppingItem(HOUSEHOLD, auto.id)).toMatchObject({
      id: auto.id,
      quantityMilli: 1400,
      localRevision: 3,
    });

    // Borrar el lote (ya sincronizado) deja stock 0 y mantiene el único automático.
    store.items.set(created.item.id, {
      ...store.items.get(created.item.id)!,
      syncStatus: 'SYNCED',
      localRevision: 0,
      everSynced: true,
    });
    deleteItem(store, context, HOUSEHOLD, created.item.id);
    expect(store.getShoppingItem(HOUSEHOLD, auto.id)?.quantityMilli).toBe(2000);

    // Consumir lo último de un lote sincronizado también recalcula.
    const second = createItem(store, context, HOUSEHOLD, 'FRIDGE', {
      kind: 'INGREDIENT',
      productId: 'p1',
      newProduct: null,
      quantityMilli: 800,
      unit: 'L',
      state: 'SEALED',
      purchasedOn: null,
      printedExpiry: null,
      expiresOn: null,
      recipeRef: null,
      portions: null,
    });
    expect(store.getShoppingItem(HOUSEHOLD, auto.id)?.quantityMilli).toBe(1200);
    store.items.set(second.item.id, {
      ...store.items.get(second.item.id)!,
      syncStatus: 'SYNCED',
      localRevision: 0,
      everSynced: true,
    });
    const consumed = consumeItem(store, context, HOUSEHOLD, second.item.id, 800);
    expect(consumed.mode).toBe('soft_deleted');
    expect(store.getShoppingItem(HOUSEHOLD, auto.id)?.quantityMilli).toBe(2000);
  });

  it('editar y borrar lotes y editar productos disparan recálculo; mover/abrir no', () => {
    store.products.set(
      'p1',
      productSeed({ isPriority: true, minQuantityMilli: 2000, syncStatus: 'SYNCED' }),
    );
    const created = createItem(store, context, HOUSEHOLD, 'PANTRY', {
      kind: 'INGREDIENT',
      productId: 'p1',
      newProduct: null,
      quantityMilli: 500,
      unit: 'L',
      state: 'SEALED',
      purchasedOn: null,
      printedExpiry: null,
      expiresOn: null,
      recipeRef: null,
      portions: null,
    });
    const auto = listPendingShoppingItems(store, HOUSEHOLD)[0];
    expect(auto.quantityMilli).toBe(1500);
    const beforeOpenUpdatedAt = store.getShoppingItem(HOUSEHOLD, auto.id)?.updatedAt;
    const beforeOpenRevision = store.getShoppingItem(HOUSEHOLD, auto.id)?.localRevision;

    openItem(store, context, HOUSEHOLD, created.item.id);
    moveItem(store, context, HOUSEHOLD, created.item.id, 'FRIDGE');
    expect(store.getShoppingItem(HOUSEHOLD, auto.id)).toMatchObject({
      updatedAt: beforeOpenUpdatedAt,
      localRevision: beforeOpenRevision,
    });

    updateItem(store, context, HOUSEHOLD, created.item.id, {
      kind: 'INGREDIENT',
      productId: 'p1',
      newProduct: null,
      quantityMilli: 800,
      unit: 'L',
      state: 'OPENED',
      purchasedOn: null,
      printedExpiry: null,
      expiresOn: null,
      recipeRef: null,
      portions: null,
    });
    expect(store.getShoppingItem(HOUSEHOLD, auto.id)?.quantityMilli).toBe(1200);

    updateProduct(store, context, HOUSEHOLD, 'p1', {
      name: 'Leche',
      defaultUnit: 'L',
      isPriority: true,
      minQuantityMilli: 1500,
    });
    expect(store.getShoppingItem(HOUSEHOLD, auto.id)?.quantityMilli).toBe(700);

    updateProduct(store, context, HOUSEHOLD, 'p1', {
      name: 'Leche',
      defaultUnit: 'L',
      isPriority: false,
      minQuantityMilli: null,
    });
    // El automático nunca se sincronizó -> borrado físico.
    expect(store.getShoppingItem(HOUSEHOLD, auto.id)).toBeNull();
  });

  it('borrar un producto cancela el automático y conserva el manual como snapshot', () => {
    store.products.set(
      'p1',
      productSeed({ isPriority: true, minQuantityMilli: 2000, syncStatus: 'SYNCED' }),
    );
    store.shoppingItems.set(
      'auto-synced',
      shoppingSeed({ id: 'auto-synced', everSynced: true, syncStatus: 'SYNCED' }),
    );
    store.shoppingItems.set(
      'manual-snapshot',
      shoppingSeed({
        id: 'manual-snapshot',
        source: 'MANUAL',
        quantityMilli: 500,
        syncStatus: 'SYNCED',
        everSynced: true,
      }),
    );

    deleteProduct(store, context, HOUSEHOLD, 'p1');
    expect(store.getProduct(HOUSEHOLD, 'p1')?.deletedAt).not.toBeNull();
    expect(store.getShoppingItem(HOUSEHOLD, 'auto-synced')).toMatchObject({
      syncStatus: 'PENDING_DELETE',
    });
    expect(store.getShoppingItem(HOUSEHOLD, 'manual-snapshot')).toMatchObject({
      deletedAt: null,
      productId: 'p1',
      source: 'MANUAL',
    });

    // Producto local nunca sincronizado: el manual se conserva sin vínculo.
    store.products.set(
      'p-local',
      productSeed({ id: 'p-local', everSynced: false, syncStatus: 'PENDING_UPSERT' }),
    );
    store.shoppingItems.set(
      'manual-local',
      shoppingSeed({
        id: 'manual-local',
        productId: 'p-local',
        source: 'MANUAL',
        everSynced: false,
        syncStatus: 'PENDING_UPSERT',
      }),
    );
    deleteProduct(store, context, HOUSEHOLD, 'p-local');
    expect(store.getProduct(HOUSEHOLD, 'p-local')).toBeNull();
    expect(store.getShoppingItem(HOUSEHOLD, 'manual-local')).toMatchObject({
      productId: null,
      syncStatus: 'PENDING_UPSERT',
    });
  });

  it('crear un producto prioritario ya crea su automático y refresh es idempotente', () => {
    const product = createProduct(store, context, HOUSEHOLD, {
      name: 'Leche',
      defaultUnit: 'L',
      isPriority: true,
      minQuantityMilli: 2000,
    });
    const auto = listPendingShoppingItems(store, HOUSEHOLD)[0];
    expect(auto).toMatchObject({ productId: product.id, quantityMilli: 2000 });
    const updatedAt = auto.updatedAt;
    refreshShoppingList(store, context, HOUSEHOLD);
    expect(store.getShoppingItem(HOUSEHOLD, auto.id)).toMatchObject({
      updatedAt,
      localRevision: 1,
    });
    refreshShoppingList(store, context, HOUSEHOLD);
    expect(store.getShoppingItem(HOUSEHOLD, auto.id)).toMatchObject({
      updatedAt,
      localRevision: 1,
    });
  });
});

describe('casos de uso manuales de la lista', () => {
  let store: MemoryInventoryStore;
  let context: ReturnType<typeof createTestContext>;

  beforeEach(() => {
    store = new MemoryInventoryStore();
    store.addHousehold(HOUSEHOLD);
    store.addHousehold(OTHER_HOUSEHOLD);
    store.products.set('p1', productSeed());
    context = createTestContext();
  });

  it('valida nombre, cantidad, unidad, producto y duplicados pendientes', () => {
    expect(() =>
      createManualShoppingItem(store, context, HOUSEHOLD, {
        name: '  ',
        quantityMilli: 1000,
        unit: 'L',
      }),
    ).toThrow(expect.objectContaining({ key: 'shopping.validation.nameRequired' }));
    expect(() =>
      createManualShoppingItem(store, context, HOUSEHOLD, {
        name: 'x'.repeat(121),
        quantityMilli: 1000,
        unit: 'L',
      }),
    ).toThrow(expect.objectContaining({ key: 'shopping.validation.nameLength' }));
    expect(() =>
      createManualShoppingItem(store, context, HOUSEHOLD, {
        name: 'Pan',
        quantityMilli: 0,
        unit: 'UNIT',
      }),
    ).toThrow(ShoppingError);
    expect(() =>
      createManualShoppingItem(store, context, HOUSEHOLD, {
        name: 'Pan',
        quantityMilli: 1000,
        unit: 'L',
        productId: 'missing',
      }),
    ).toThrow(expect.objectContaining({ code: 'product_not_found' }));
    expect(() =>
      createManualShoppingItem(store, context, HOUSEHOLD, {
        name: 'Pan',
        quantityMilli: 1000,
        unit: 'UNIT',
        productId: 'p1',
      }),
    ).toThrow(expect.objectContaining({ key: 'shopping.validation.unitMismatch' }));

    const item = createManualShoppingItem(store, context, HOUSEHOLD, {
      name: ' Leche ',
      quantityMilli: 1000,
      unit: 'L',
      productId: 'p1',
    });
    expect(item).toMatchObject({
      name: 'Leche',
      productId: 'p1',
      source: 'MANUAL',
      status: 'PENDING',
      syncStatus: 'PENDING_UPSERT',
      localRevision: 1,
    });
    expect(() =>
      createManualShoppingItem(store, context, HOUSEHOLD, {
        name: 'Otra leche',
        quantityMilli: 1000,
        unit: 'L',
        productId: 'p1',
      }),
    ).toThrow(expect.objectContaining({ code: 'shopping_item_duplicate' }));
  });

  it('editar un automático lo convierte en manual, y un comprado es inmutable', () => {
    store.shoppingItems.set('auto', shoppingSeed({ id: 'auto', source: 'AUTO_PRIORITY' }));
    const updated = updateManualShoppingItem(store, context, HOUSEHOLD, 'auto', {
      name: 'Leche entera',
      quantityMilli: 1500,
      unit: 'L',
    });
    expect(updated).toMatchObject({
      id: 'auto',
      source: 'MANUAL',
      name: 'Leche entera',
      quantityMilli: 1500,
      syncStatus: 'PENDING_UPSERT',
      localRevision: 1,
    });
    const same = updateManualShoppingItem(store, context, HOUSEHOLD, 'auto', {
      name: 'Leche entera',
      quantityMilli: 1500,
      unit: 'L',
    });
    expect(same.updatedAt).toBe(updated.updatedAt);
    expect(same.localRevision).toBe(1);

    store.shoppingItems.set(
      'bought',
      shoppingSeed({
        id: 'bought',
        status: 'BOUGHT',
        boughtAt: '2026-01-04T10:00:00.000Z',
      }),
    );
    expect(() =>
      updateManualShoppingItem(store, context, HOUSEHOLD, 'bought', {
        name: 'Leche',
        quantityMilli: 1000,
        unit: 'L',
      }),
    ).toThrow(expect.objectContaining({ code: 'shopping_item_immutable' }));
    expect(() => deleteShoppingItem(store, context, HOUSEHOLD, 'bought')).toThrow(
      expect.objectContaining({ code: 'shopping_item_immutable' }),
    );
  });

  it('borra físicamente lo nunca sincronizado, lógico lo sincronizado y no recalcula', () => {
    store.products.set('p1', productSeed({ isPriority: true, minQuantityMilli: 2000 }));
    store.shoppingItems.set('auto', shoppingSeed({ id: 'auto', everSynced: false }));
    expect(deleteShoppingItem(store, context, HOUSEHOLD, 'auto')).toEqual({ mode: 'hard' });
    expect(store.getShoppingItem(HOUSEHOLD, 'auto')).toBeNull();
    expect(listPendingShoppingItems(store, HOUSEHOLD)).toHaveLength(0);

    refreshShoppingList(store, context, HOUSEHOLD);
    const recreated = listPendingShoppingItems(store, HOUSEHOLD)[0];
    expect(recreated.id).not.toBe('auto');

    store.shoppingItems.set(
      'manual-synced',
      shoppingSeed({ id: 'manual-synced', source: 'MANUAL', everSynced: true }),
    );
    const soft = deleteShoppingItem(store, context, HOUSEHOLD, 'manual-synced');
    expect(soft).toMatchObject({
      mode: 'soft',
      item: { syncStatus: 'PENDING_DELETE', localRevision: 1 },
    });
    expect(() => deleteShoppingItem(store, context, HOUSEHOLD, 'missing')).toThrow(
      expect.objectContaining({ code: 'shopping_item_not_found' }),
    );
  });
});

describe('compra local de un ítem de la lista', () => {
  let store: MemoryInventoryStore;
  let context: ReturnType<typeof createTestContext>;

  beforeEach(() => {
    store = new MemoryInventoryStore();
    store.addHousehold(HOUSEHOLD);
    store.products.set('p1', productSeed({ isPriority: true, minQuantityMilli: 2000 }));
    store.shoppingItems.set(
      'auto',
      shoppingSeed({
        id: 'auto',
        quantityMilli: 2000,
        everSynced: true,
        syncStatus: 'SYNCED',
      }),
    );
    context = { ...createTestContext(), catalog: catalogWithYogur(), timezoneFor: () => 'UTC' };
  });

  it('compra un ítem con producto: ingresa lote + ADD, marca BOUGHT y crea el automático restante', () => {
    const result = buyShoppingItem(store, context, HOUSEHOLD, 'auto', {
      quantityMilli: 1500,
      location: 'FRIDGE',
      purchasedOn: '2026-06-14',
      printedExpiry: null,
      expiresOn: '2026-12-31',
      expiryEdited: true,
    });

    expect(result.item).toMatchObject({
      productId: 'p1',
      kind: 'INGREDIENT',
      state: 'SEALED',
      quantityMilli: 1500,
      unit: 'L',
      location: 'FRIDGE',
      purchasedOn: '2026-06-14',
      expiresOn: '2026-12-31',
      expirySource: 'USER',
      syncStatus: 'PENDING_UPSERT',
      everSynced: false,
    });
    expect(result.movement).toMatchObject({
      itemId: result.item.id,
      type: 'ADD',
      quantityDeltaMilli: 1500,
      toLocation: 'FRIDGE',
      syncStatus: 'PENDING_UPSERT',
    });
    expect(result.shoppingItem).toMatchObject({
      id: 'auto',
      productId: 'p1',
      unit: 'L',
      status: 'BOUGHT',
      boughtAt: '2026-06-15T10:00:00.000Z',
      syncStatus: 'PENDING_UPSERT',
      localRevision: 1,
    });
    expect(store.items.get(result.item.id)).toEqual(result.item);
    expect(store.movements.get(result.movement.id)).toEqual(result.movement);

    const pending = listPendingShoppingItems(store, HOUSEHOLD);
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({
      productId: 'p1',
      quantityMilli: 500,
      source: 'AUTO_PRIORITY',
      status: 'PENDING',
    });
    expect(pending[0].id).not.toBe('auto');
  });

  it('si la compra cubre el mínimo no queda ningún pendiente automático', () => {
    buyShoppingItem(store, context, HOUSEHOLD, 'auto', {
      quantityMilli: 2000,
      location: 'PANTRY',
      expiryEdited: true,
      expiresOn: null,
    });
    expect(listPendingShoppingItems(store, HOUSEHOLD)).toHaveLength(0);
    expect(store.getShoppingItem(HOUSEHOLD, 'auto')?.status).toBe('BOUGHT');
  });

  it('crea un producto nuevo en la misma compra y calcula la caducidad con la regla', () => {
    store.products.clear();
    store.shoppingItems.clear();
    store.shoppingItems.set(
      'manual',
      shoppingSeed({
        id: 'manual',
        productId: null,
        name: 'Yogur',
        quantityMilli: 2000,
        unit: 'UNIT',
        source: 'MANUAL',
        everSynced: false,
        syncStatus: 'PENDING_UPSERT',
      }),
    );

    const result = buyShoppingItem(store, context, HOUSEHOLD, 'manual', {
      quantityMilli: 3000,
      location: 'PANTRY',
      newProduct: {
        name: 'Yogur natural',
        defaultUnit: 'UNIT',
        catalogFoodId: FOOD_YOGUR.id,
        isPriority: false,
        minQuantityMilli: null,
      },
    });

    expect(result.createdProduct).toMatchObject({
      name: 'Yogur natural',
      defaultUnit: 'UNIT',
      catalogFoodId: FOOD_YOGUR.id,
      syncStatus: 'PENDING_UPSERT',
      everSynced: false,
    });
    expect(result.product.id).toBe(result.createdProduct?.id);
    expect(result.item).toMatchObject({
      productId: result.product.id,
      quantityMilli: 3000,
      unit: 'UNIT',
      location: 'PANTRY',
      expiresOn: '2026-07-15',
      expirySource: 'RULE',
    });
    expect(result.shoppingItem).toMatchObject({
      id: 'manual',
      productId: result.product.id,
      unit: 'UNIT',
      status: 'BOUGHT',
      boughtAt: result.item.createdAt,
    });
  });

  it('vincula un producto existente al comprar un manual sin producto', () => {
    store.products.set('p2', productSeed({ id: 'p2', name: 'Arroz', defaultUnit: 'KG' }));
    store.shoppingItems.set(
      'manual',
      shoppingSeed({
        id: 'manual',
        productId: null,
        name: 'Arroz',
        unit: 'KG',
        quantityMilli: 1000,
        source: 'MANUAL',
        everSynced: false,
      }),
    );

    const result = buyShoppingItem(store, context, HOUSEHOLD, 'manual', {
      quantityMilli: 1000,
      location: 'PANTRY',
      productId: 'p2',
      expiryEdited: true,
      expiresOn: null,
    });
    expect(result.item).toMatchObject({ productId: 'p2', unit: 'KG', quantityMilli: 1000 });
    expect(result.shoppingItem).toMatchObject({
      productId: 'p2',
      unit: 'KG',
      status: 'BOUGHT',
    });
  });

  it('valida los datos de compra y revierte la transacción si algo falla', () => {
    expect(() =>
      buyShoppingItem(store, context, HOUSEHOLD, 'auto', {
        quantityMilli: 1000,
        location: null,
      }),
    ).toThrow(expect.objectContaining({ key: 'inventory.validation.locationInvalid' }));
    expect(() =>
      buyShoppingItem(store, context, HOUSEHOLD, 'auto', {
        quantityMilli: 0,
        location: 'FRIDGE',
      }),
    ).toThrow(expect.objectContaining({ key: 'shopping.validation.quantityInvalid' }));
    expect(() =>
      buyShoppingItem(store, context, HOUSEHOLD, 'auto', {
        quantityMilli: 1000,
        location: 'FRIDGE',
        productId: 'p1',
      }),
    ).toThrow(expect.objectContaining({ key: 'shopping.validation.productNotAllowed' }));
    expect(() =>
      buyShoppingItem(store, context, HOUSEHOLD, 'auto', {
        quantityMilli: 1000,
        location: 'FRIDGE',
        purchasedOn: '2026-06-14',
        expiresOn: '2026-06-01',
        expiryEdited: true,
      }),
    ).toThrow(expect.objectContaining({ key: 'inventory.validation.expiresBeforePurchased' }));
    expect(() =>
      buyShoppingItem(store, context, HOUSEHOLD, 'auto', {
        quantityMilli: 1000,
        location: 'FRIDGE',
        purchasedOn: '2026-02-30',
      }),
    ).toThrow(expect.objectContaining({ key: 'inventory.validation.dateInvalid' }));

    store.shoppingItems.set(
      'no-product',
      shoppingSeed({
        id: 'no-product',
        productId: null,
        name: 'Pan',
        unit: 'UNIT',
        source: 'MANUAL',
        everSynced: false,
      }),
    );
    expect(() =>
      buyShoppingItem(store, context, HOUSEHOLD, 'no-product', {
        quantityMilli: 1000,
        location: 'FRIDGE',
      }),
    ).toThrow(expect.objectContaining({ key: 'shopping.validation.productRequired' }));
    expect(() =>
      buyShoppingItem(store, context, HOUSEHOLD, 'no-product', {
        quantityMilli: 1000,
        location: 'FRIDGE',
        productId: 'p1',
        newProduct: { name: 'Pan', defaultUnit: 'UNIT' },
      }),
    ).toThrow(expect.objectContaining({ key: 'shopping.validation.productRequired' }));

    const beforeItems = store.items.size;
    expect(() =>
      buyShoppingItem(store, context, HOUSEHOLD, 'no-product', {
        quantityMilli: 1000,
        location: 'FRIDGE',
        newProduct: { name: '   ', defaultUnit: 'UNIT' },
      }),
    ).toThrow(expect.objectContaining({ code: 'validation' }));
    expect(store.items.size).toBe(beforeItems);
    expect(store.getShoppingItem(HOUSEHOLD, 'no-product')?.status).toBe('PENDING');

    // Rollback explícito del store en memoria.
    expect(() =>
      store.runInTransaction(HOUSEHOLD, (tx) => {
        tx.saveShoppingItem(shoppingSeed({ id: 'will-rollback' }));
        throw new Error('boom');
      }),
    ).toThrow('boom');
    expect(store.getShoppingItem(HOUSEHOLD, 'will-rollback')).toBeNull();

    expect(() =>
      buyShoppingItem(store, context, HOUSEHOLD, 'missing', {
        quantityMilli: 1000,
        location: 'FRIDGE',
      }),
    ).toThrow(expect.objectContaining({ code: 'shopping_item_not_found' }));
    store.shoppingItems.set(
      'bought',
      shoppingSeed({
        id: 'bought',
        status: 'BOUGHT',
        boughtAt: '2026-06-01T10:00:00.000Z',
      }),
    );
    expect(() =>
      buyShoppingItem(store, context, HOUSEHOLD, 'bought', {
        quantityMilli: 1000,
        location: 'FRIDGE',
      }),
    ).toThrow(expect.objectContaining({ code: 'shopping_item_immutable' }));
  });

  it('calcula caducidad impresa si existe y deja null si no hay regla ni fecha', () => {
    store.products.set(
      'p1',
      productSeed({ isPriority: true, minQuantityMilli: 2000, catalogFoodId: null }),
    );
    const printed = buyShoppingItem(store, context, HOUSEHOLD, 'auto', {
      quantityMilli: 1000,
      location: 'FRIDGE',
      printedExpiry: '2026-12-01',
    });
    expect(printed.item).toMatchObject({
      expiresOn: '2026-12-01',
      expirySource: 'PRINTED',
    });

    store.shoppingItems.set(
      'auto2',
      shoppingSeed({ id: 'auto2', productId: 'p1', quantityMilli: 1000 }),
    );
    const missing = buyShoppingItem(store, context, HOUSEHOLD, 'auto2', {
      quantityMilli: 500,
      location: 'FRIDGE',
    });
    expect(missing.item).toMatchObject({ expiresOn: null, expirySource: null });
  });
});

describe('sugerencias de dieta en la lista de la compra', () => {
  let store: MemoryInventoryStore;
  let context: ReturnType<typeof createTestContext>;

  beforeEach(() => {
    store = new MemoryInventoryStore();
    store.addHousehold(HOUSEHOLD);
    store.addHousehold(OTHER_HOUSEHOLD);
    context = createTestContext();
  });

  it('crea un pendiente DIET_SUGGESTION sin producto y reutiliza el mismo nombre normalizado', () => {
    const first = addDietSuggestionToShoppingList(store, context, HOUSEHOLD, {
      foodCatalogId: 'food-manzana',
      name: 'Manzana',
      quantityMilli: 12000,
      unit: 'UNIT',
    });

    expect(first).toMatchObject({
      productId: null,
      name: 'Manzana',
      quantityMilli: 12000,
      unit: 'UNIT',
      source: 'DIET_SUGGESTION',
      status: 'PENDING',
      syncStatus: 'PENDING_UPSERT',
      localRevision: 1,
      everSynced: false,
    });
    expect(
      findPendingShoppingItemForDietSuggestion(store, HOUSEHOLD, {
        foodCatalogId: 'food-manzana',
        name: '  manzana ',
        quantityMilli: 1000,
        unit: 'UNIT',
      })?.id,
    ).toBe(first.id);

    const reused = addDietSuggestionToShoppingList(store, context, HOUSEHOLD, {
      foodCatalogId: 'food-manzana',
      name: 'MANZANA',
      quantityMilli: 99000,
      unit: 'UNIT',
    });
    expect(reused.id).toBe(first.id);
    expect(store.listShoppingItems(HOUSEHOLD)).toHaveLength(1);
  });

  it('vincula un producto activo del catálogo o del mismo nombre y convierte unidades exactas', () => {
    store.products.set(
      'p-leche',
      productSeed({
        id: 'p-leche',
        name: 'Leche entera',
        catalogFoodId: 'food-leche',
        defaultUnit: 'L',
      }),
    );
    const linked = addDietSuggestionToShoppingList(store, context, HOUSEHOLD, {
      foodCatalogId: 'food-leche',
      name: 'Leche',
      quantityMilli: 250000,
      unit: 'ML',
    });
    expect(linked).toMatchObject({
      productId: 'p-leche',
      name: 'Leche entera',
      quantityMilli: 250,
      unit: 'L',
      source: 'DIET_SUGGESTION',
    });

    store.products.set(
      'p-manzana',
      productSeed({
        id: 'p-manzana',
        name: 'Manzana',
        catalogFoodId: null,
        defaultUnit: 'UNIT',
      }),
    );
    const byName = addDietSuggestionToShoppingList(store, context, HOUSEHOLD, {
      foodCatalogId: 'food-desconocido',
      name: ' manzana ',
      quantityMilli: 3000,
      unit: 'UNIT',
    });
    expect(byName).toMatchObject({
      productId: 'p-manzana',
      name: 'Manzana',
      quantityMilli: 3000,
      unit: 'UNIT',
      source: 'DIET_SUGGESTION',
    });
  });

  it('reutiliza un pendiente manual o automático existente sin duplicar', () => {
    const manual = createManualShoppingItem(store, context, HOUSEHOLD, {
      name: 'Manzana',
      quantityMilli: 1000,
      unit: 'UNIT',
    });
    const reusedManual = addDietSuggestionToShoppingList(store, context, HOUSEHOLD, {
      foodCatalogId: 'food-manzana',
      name: 'Manzana',
      quantityMilli: 12000,
      unit: 'UNIT',
    });
    expect(reusedManual.id).toBe(manual.id);
    expect(reusedManual.source).toBe('MANUAL');

    store.products.set(
      'p1',
      productSeed({
        id: 'p1',
        name: 'Leche',
        catalogFoodId: 'food-leche',
        defaultUnit: 'L',
        isPriority: true,
        minQuantityMilli: 2000,
      }),
    );
    refreshShoppingList(store, context, HOUSEHOLD);
    const auto = listPendingShoppingItems(store, HOUSEHOLD).find(
      (entry) => entry.productId === 'p1',
    );
    expect(auto?.source).toBe('AUTO_PRIORITY');
    const reusedAuto = addDietSuggestionToShoppingList(store, context, HOUSEHOLD, {
      foodCatalogId: 'food-leche',
      name: 'Leche',
      quantityMilli: 1000,
      unit: 'L',
    });
    expect(reusedAuto.id).toBe(auto?.id);
    expect(
      listPendingShoppingItems(store, HOUSEHOLD).filter((entry) => entry.productId === 'p1'),
    ).toHaveLength(1);
  });

  it('editar la sugerencia la pasa a MANUAL, refresh no la toca y bloquea automáticos', () => {
    store.products.set(
      'p1',
      productSeed({
        id: 'p1',
        name: 'Leche',
        catalogFoodId: 'food-leche',
        defaultUnit: 'L',
        isPriority: true,
        minQuantityMilli: 2000,
      }),
    );
    const suggestion = addDietSuggestionToShoppingList(store, context, HOUSEHOLD, {
      foodCatalogId: 'food-leche',
      name: 'Leche',
      quantityMilli: 1000,
      unit: 'L',
    });
    expect(suggestion).toMatchObject({ productId: 'p1', source: 'DIET_SUGGESTION' });

    refreshShoppingList(store, context, HOUSEHOLD);
    expect(store.listShoppingItems(HOUSEHOLD)).toHaveLength(1);
    expect(store.getShoppingItem(HOUSEHOLD, suggestion.id)).toMatchObject({
      source: 'DIET_SUGGESTION',
      status: 'PENDING',
    });

    const edited = updateManualShoppingItem(store, context, HOUSEHOLD, suggestion.id, {
      productId: 'p1',
      name: 'Leche entera',
      quantityMilli: 1500,
      unit: 'L',
    });
    expect(edited).toMatchObject({
      id: suggestion.id,
      source: 'MANUAL',
      name: 'Leche entera',
      quantityMilli: 1500,
      syncStatus: 'PENDING_UPSERT',
    });
  });

  it('valida nombre, cantidad y unidad antes de crear nada', () => {
    expect(() =>
      addDietSuggestionToShoppingList(store, context, HOUSEHOLD, {
        foodCatalogId: null,
        name: '  ',
        quantityMilli: 1000,
        unit: 'UNIT',
      }),
    ).toThrow(expect.objectContaining({ key: 'shopping.validation.nameRequired' }));
    expect(() =>
      addDietSuggestionToShoppingList(store, context, HOUSEHOLD, {
        foodCatalogId: null,
        name: 'Manzana',
        quantityMilli: 0,
        unit: 'UNIT',
      }),
    ).toThrow(expect.objectContaining({ key: 'shopping.validation.quantityInvalid' }));
    expect(() =>
      addDietSuggestionToShoppingList(store, context, HOUSEHOLD, {
        foodCatalogId: null,
        name: 'Manzana',
        quantityMilli: 1000,
        unit: 'INVALID' as never,
      }),
    ).toThrow(expect.objectContaining({ key: 'inventory.validation.unitInvalid' }));
    expect(store.listShoppingItems(HOUSEHOLD)).toHaveLength(0);
  });
});

describe('errores de dominio sin tocar inventario', () => {
  it('conserva el código de InventoryError al consumir de más', () => {
    const store = new MemoryInventoryStore();
    const context = createTestContext();
    store.items.set('i1', itemSeed({ id: 'i1', quantityMilli: 500 }));
    expect(() => consumeItem(store, context, HOUSEHOLD, 'i1', 600)).toThrow(InventoryError);
  });
});
