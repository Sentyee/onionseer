import type { FoodCatalogEntry, ShelfLifeRule } from '@/src/features/catalog/domain/catalog';
import { InventoryError, inventoryErrorKey } from '@/src/features/inventory/domain/errors';
import type { InventoryContext } from '@/src/features/inventory/domain/types';
import {
  createItem,
  createProduct,
  moveItem,
  openItem,
  thawItem,
  updateItem,
  updateProduct,
} from '@/src/features/inventory/domain/useCases';
import { MemoryCatalogRepository } from '../test-utils/memoryCatalogRepository';
import { MemoryInventoryStore, createTestContext } from '../test-utils/memoryInventoryStore';

const HOUSEHOLD = '11111111-1111-4111-8111-111111111111';
const T1 = '2026-01-01T00:00:00.000Z';

const CALABAZA: FoodCatalogEntry = {
  id: 'food-calabaza',
  nameEs: 'Calabaza',
  nameEn: 'Pumpkin',
  foodGroup: 'VERDURA',
  defaultUnit: 'KG',
  createdAt: T1,
  updatedAt: T1,
};

function rule(
  id: string,
  scope: { foodId?: string; foodGroup?: ShelfLifeRule['foodGroup'] },
  location: ShelfLifeRule['location'],
  state: ShelfLifeRule['state'],
  days: number,
): ShelfLifeRule {
  return {
    id,
    foodId: scope.foodId ?? null,
    foodGroup: scope.foodGroup ?? null,
    location,
    state,
    days,
    notesEs: null,
    notesEn: null,
    createdAt: T1,
    updatedAt: T1,
  };
}

function setup() {
  const store = new MemoryInventoryStore();
  const catalog = new MemoryCatalogRepository();
  catalog.applySync(
    [CALABAZA],
    [
      rule('r-cal-pantry', { foodId: CALABAZA.id }, 'PANTRY', 'SEALED', 90),
      rule('r-cal-fridge-open', { foodId: CALABAZA.id }, 'FRIDGE', 'OPENED', 5),
      rule('r-cal-freezer', { foodId: CALABAZA.id }, 'FREEZER', 'SEALED', 300),
      rule('r-cal-thawed', { foodId: CALABAZA.id }, null, 'THAWED', 2),
      rule('r-verdura-freezer-open', { foodGroup: 'VERDURA' }, 'FREEZER', 'OPENED', 60),
    ],
    T1,
  );
  const base = createTestContext();
  const context: InventoryContext = {
    ...base,
    catalog,
    timezoneFor: () => 'Europe/Madrid',
  };
  const product = createProduct(store, context, HOUSEHOLD, {
    name: 'Calabaza del huerto',
    defaultUnit: 'KG',
    catalogFoodId: CALABAZA.id,
  });
  return { store, catalog, context, product };
}

function ingredientInput(productId: string | null, overrides: Record<string, unknown> = {}) {
  return {
    kind: 'INGREDIENT' as const,
    productId,
    newProduct: null,
    quantityMilli: 1000,
    unit: 'KG' as const,
    state: 'SEALED' as const,
    purchasedOn: '2026-06-01',
    printedExpiry: null,
    expiresOn: null,
    recipeRef: null,
    portions: null,
    ...overrides,
  };
}

describe('casos de uso: caducidad automática y acciones de lote', () => {
  it('el alta calcula con regla si no se toca la fecha y guarda USER si se toca', () => {
    const { store, context, product } = setup();

    const automatic = createItem(store, context, HOUSEHOLD, 'PANTRY', ingredientInput(product.id));
    expect(automatic.item).toMatchObject({
      expiresOn: '2026-08-30',
      expirySource: 'RULE',
      openedAt: null,
      thawedAt: null,
      locationSince: automatic.item.createdAt,
    });

    const manual = createItem(
      store,
      context,
      HOUSEHOLD,
      'PANTRY',
      ingredientInput(product.id, {
        expiresOn: '2026-07-01',
        expiryEdited: true,
      }),
    );
    expect(manual.item).toMatchObject({
      expiresOn: '2026-07-01',
      expirySource: 'USER',
    });
  });

  it('sin regla ni fecha impresa deja la caducidad vacía (nunca inventa)', () => {
    const { store, context, product } = setup();
    const custom = createProduct(store, context, HOUSEHOLD, {
      name: 'Producto casero',
      defaultUnit: 'UNIT',
    });

    const result = createItem(store, context, HOUSEHOLD, 'PANTRY', ingredientInput(custom.id));
    expect(result.item.expiresOn).toBeNull();
    expect(result.item.expirySource).toBeNull();

    const withPrinted = createItem(
      store,
      context,
      HOUSEHOLD,
      'PANTRY',
      ingredientInput(custom.id, { printedExpiry: '2026-07-15' }),
    );
    expect(withPrinted.item).toMatchObject({
      expiresOn: '2026-07-15',
      expirySource: 'PRINTED',
    });

    const dish = createItem(store, context, HOUSEHOLD, 'PANTRY', {
      ...ingredientInput(null),
      kind: 'PREPARED_DISH',
      unit: 'UNIT',
      recipeRef: 'Guiso',
    });
    expect(dish.item.expiresOn).toBeNull();
    expect(dish.item.expirySource).toBeNull();
  });

  it('editar recalcula si el origen era PRINTED/RULE, mantiene USER y admite fecha manual', () => {
    const { store, context, product } = setup();

    const created = createItem(store, context, HOUSEHOLD, 'PANTRY', ingredientInput(product.id));
    expect(created.item.expirySource).toBe('RULE');

    const updated = updateItem(store, context, HOUSEHOLD, created.item.id, {
      ...ingredientInput(product.id, { quantityMilli: 2000, purchasedOn: '2026-06-10' }),
      expiryEdited: false,
    });
    expect(updated.item).toMatchObject({
      quantityMilli: 2000,
      expiresOn: '2026-09-08',
      expirySource: 'RULE',
    });

    const manual = updateItem(store, context, HOUSEHOLD, created.item.id, {
      ...ingredientInput(product.id, { quantityMilli: 2000, expiresOn: '2026-07-20' }),
      expiryEdited: true,
    });
    expect(manual.item).toMatchObject({
      expiresOn: '2026-07-20',
      expirySource: 'USER',
    });

    // Sin tocar la fecha, un origen USER se conserva aunque cambien otros campos.
    const kept = updateItem(store, context, HOUSEHOLD, created.item.id, {
      ...ingredientInput(product.id, {
        quantityMilli: 2500,
        purchasedOn: '2026-06-12',
        expiresOn: '2026-07-25',
      }),
      expiryEdited: false,
    });
    expect(kept.item).toMatchObject({
      quantityMilli: 2500,
      expiresOn: '2026-07-20',
      expirySource: 'USER',
    });
  });

  it('los platos preparados usan PLATO_PREPARADO desde location_since al crear', () => {
    const { store, context } = setup();
    context.catalog = {
      ...context.catalog!,
      listRules: () => [
        rule('r-plato-fridge', { foodGroup: 'PLATO_PREPARADO' }, 'FRIDGE', 'SEALED', 3),
      ],
    };
    const result = createItem(store, context, HOUSEHOLD, 'FRIDGE', {
      ...ingredientInput(null),
      kind: 'PREPARED_DISH',
      unit: 'UNIT',
      purchasedOn: '2026-05-01',
      recipeRef: 'Lentejas',
    });
    // Ahora (15 jun local) + 3 días.
    expect(result.item).toMatchObject({
      expiresOn: '2026-06-18',
      expirySource: 'RULE',
    });
  });

  it('mover calabaza a congelador recalcula desde la congelación e ignora la impresa', () => {
    const { store, context, product } = setup();
    const created = createItem(
      store,
      context,
      HOUSEHOLD,
      'PANTRY',
      ingredientInput(product.id, {
        printedExpiry: '2026-07-15',
        expiresOn: '2026-07-15',
        expiryEdited: false,
      }),
    );
    expect(created.item).toMatchObject({
      expiresOn: '2026-07-15',
      expirySource: 'PRINTED',
    });

    const moved = moveItem(store, context, HOUSEHOLD, created.item.id, 'FREEZER');
    // Congelado el 15 jun local: +300 días.
    expect(moved.item).toMatchObject({
      location: 'FREEZER',
      expiresOn: '2027-04-11',
      expirySource: 'RULE',
    });
    expect(moved.movement).toMatchObject({
      type: 'MOVE',
      fromLocation: 'PANTRY',
      toLocation: 'FREEZER',
      quantityDeltaMilli: null,
    });
  });

  it('abrir fija opened_at, recalcula y genera OPEN; sin regla deja la fecha vacía', () => {
    const { store, context, product } = setup();
    const created = createItem(
      store,
      context,
      HOUSEHOLD,
      'FRIDGE',
      ingredientInput(product.id, {
        printedExpiry: '2026-07-01',
        expiresOn: '2026-07-01',
        expiryEdited: false,
      }),
    );
    expect(created.item.expirySource).toBe('PRINTED');

    const opened = openItem(store, context, HOUSEHOLD, created.item.id);
    expect(opened.item.state).toBe('OPENED');
    expect(opened.item.openedAt).toBe(opened.item.updatedAt);
    // 15 jun local + 5 días; la impresa (1 jul) es posterior, gana la regla.
    expect(opened.item).toMatchObject({
      expiresOn: '2026-06-20',
      expirySource: 'RULE',
    });
    expect(opened.movement).toMatchObject({
      type: 'OPEN',
      quantityDeltaMilli: null,
      fromLocation: null,
      toLocation: null,
    });

    try {
      openItem(store, context, HOUSEHOLD, created.item.id);
      throw new Error('Debía rechazar abrir dos veces');
    } catch (error) {
      expect(error).toBeInstanceOf(InventoryError);
      expect(inventoryErrorKey(error)).toBe('inventory.errors.invalidStateTransition');
    }

    // Un producto personalizado no tiene regla: abrir deja la fecha vacía.
    const custom = createProduct(store, context, HOUSEHOLD, {
      name: 'Casero',
      defaultUnit: 'UNIT',
    });
    const customItem = createItem(store, context, HOUSEHOLD, 'FRIDGE', ingredientInput(custom.id));
    const openedCustom = openItem(store, context, HOUSEHOLD, customItem.item.id);
    expect(openedCustom.item.state).toBe('OPENED');
    expect(openedCustom.item.expiresOn).toBeNull();
    expect(openedCustom.item.expirySource).toBeNull();
  });

  it('abrir en congelador es determinista y usa la regla FREEZER OPENED sin la impresa', () => {
    const { store, context, product } = setup();
    const created = createItem(
      store,
      context,
      HOUSEHOLD,
      'FREEZER',
      ingredientInput(product.id, {
        printedExpiry: '2026-07-01',
        expiresOn: '2026-07-01',
        expiryEdited: false,
      }),
    );
    expect(created.item.expiresOn).toBe('2027-04-11');

    const opened = openItem(store, context, HOUSEHOLD, created.item.id);
    expect(opened.item).toMatchObject({
      state: 'OPENED',
      location: 'FREEZER',
      // location_since (15 jun local) + regla del grupo VERDURA (60) = 14 ago.
      expiresOn: '2026-08-14',
      expirySource: 'RULE',
    });
  });

  it('descongelar fija thawed_at, mantiene ubicación y luego mover conserva la fecha', () => {
    const { store, context, product } = setup();
    const created = createItem(store, context, HOUSEHOLD, 'FREEZER', ingredientInput(product.id));
    expect(created.item).toMatchObject({
      expiresOn: '2027-04-11',
      expirySource: 'RULE',
    });

    const thawed = thawItem(store, context, HOUSEHOLD, created.item.id);
    expect(thawed.item).toMatchObject({
      state: 'THAWED',
      location: 'FREEZER',
      expiresOn: '2026-06-17',
      expirySource: 'RULE',
    });
    expect(thawed.item.thawedAt).toBe(thawed.item.updatedAt);
    expect(thawed.movement).toMatchObject({
      type: 'THAW',
      quantityDeltaMilli: null,
    });

    try {
      thawItem(store, context, HOUSEHOLD, created.item.id);
      throw new Error('Debía rechazar descongelar dos veces');
    } catch (error) {
      expect(error).toBeInstanceOf(InventoryError);
      expect(inventoryErrorKey(error)).toBe('inventory.errors.invalidStateTransition');
    }

    const moved = moveItem(store, context, HOUSEHOLD, created.item.id, 'FRIDGE');
    expect(moved.item).toMatchObject({
      state: 'THAWED',
      location: 'FRIDGE',
      expiresOn: '2026-06-17',
      expirySource: 'RULE',
    });

    // Descongelar fuera del congelador también se rechaza.
    try {
      thawItem(store, context, HOUSEHOLD, created.item.id);
      throw new Error('Debía rechazar descongelar en nevera');
    } catch (error) {
      expect(error).toBeInstanceOf(InventoryError);
    }
  });

  it('los productos guardan catalogFoodId y la creación rápida lo propaga', () => {
    const { store, context } = setup();

    const product = createProduct(store, context, HOUSEHOLD, {
      name: 'Calabaza',
      defaultUnit: 'KG',
      catalogFoodId: ` ${CALABAZA.id} `,
    });
    expect(product.catalogFoodId).toBe(CALABAZA.id);

    // Sin tocar catalogFoodId se conserva; con null se quita.
    expect(
      updateProduct(store, context, HOUSEHOLD, product.id, {
        name: 'Calabaza asada',
        defaultUnit: 'KG',
      }).catalogFoodId,
    ).toBe(CALABAZA.id);
    expect(
      updateProduct(store, context, HOUSEHOLD, product.id, {
        name: 'Calabaza asada',
        defaultUnit: 'KG',
        catalogFoodId: null,
      }).catalogFoodId,
    ).toBeNull();

    const quick = createItem(store, context, HOUSEHOLD, 'PANTRY', {
      ...ingredientInput(null, {
        newProduct: {
          name: 'Calabaza rápida',
          defaultUnit: 'KG',
          catalogFoodId: CALABAZA.id,
        },
      }),
    });
    expect(quick.product?.catalogFoodId).toBe(CALABAZA.id);
    expect(quick.item).toMatchObject({
      expiresOn: '2026-08-30',
      expirySource: 'RULE',
    });
  });

  it('guarda food_group, lo deriva del catálogo y lo usa como respaldo de caducidad', () => {
    const store = new MemoryInventoryStore();
    const catalog = new MemoryCatalogRepository();
    catalog.applySync(
      [CALABAZA],
      [rule('r-lacteo-pantry', { foodGroup: 'LACTEO' }, 'PANTRY', 'SEALED', 10)],
      T1,
    );
    const context: InventoryContext = {
      ...createTestContext(),
      catalog,
      timezoneFor: () => 'Europe/Madrid',
    };

    const manualGroup = createProduct(store, context, HOUSEHOLD, {
      name: 'Yogur natural',
      defaultUnit: 'UNIT',
      foodGroup: 'LACTEO',
    });
    expect(manualGroup.foodGroup).toBe('LACTEO');

    const derived = createProduct(store, context, HOUSEHOLD, {
      name: 'Calabaza',
      defaultUnit: 'KG',
      catalogFoodId: CALABAZA.id,
    });
    expect(derived).toMatchObject({ catalogFoodId: CALABAZA.id, foodGroup: 'VERDURA' });

    expect(() =>
      createProduct(store, context, HOUSEHOLD, {
        name: 'Calabaza',
        defaultUnit: 'KG',
        catalogFoodId: CALABAZA.id,
        foodGroup: 'LACTEO',
      }),
    ).toThrow(InventoryError);

    const item = createItem(store, context, HOUSEHOLD, 'PANTRY', {
      ...ingredientInput(manualGroup.id, { purchasedOn: '2026-06-01' }),
      unit: 'UNIT',
    });
    expect(item.item).toMatchObject({
      expiresOn: '2026-06-11',
      expirySource: 'RULE',
    });

    // Al quitar el alimento concreto, el grupo puede quedar como respaldo manual.
    const updated = updateProduct(store, context, HOUSEHOLD, derived.id, {
      name: 'Calabaza casera',
      defaultUnit: 'KG',
      catalogFoodId: null,
      foodGroup: 'VERDURA',
    });
    expect(updated).toMatchObject({ catalogFoodId: null, foodGroup: 'VERDURA' });
  });
});
