import {
  ITEM_KINDS as SCHEMA_ITEM_KINDS,
  ITEM_STATES as SCHEMA_ITEM_STATES,
  LOCATIONS as SCHEMA_LOCATIONS,
  MOVEMENT_TYPES as SCHEMA_MOVEMENT_TYPES,
  SYNC_STATUSES as SCHEMA_SYNC_STATUSES,
  UNITS as SCHEMA_UNITS,
  EXPIRY_SOURCES as SCHEMA_EXPIRY_SOURCES,
} from '@/src/core/database/schema';
import { InventoryError, inventoryErrorKey } from '@/src/features/inventory/domain/errors';
import {
  formatMilliToQuantity,
  isValidQuantityMilli,
  parseQuantityToMilli,
} from '@/src/features/inventory/domain/quantity';
import { listVisibleItems, provisionalSyncStatus } from '@/src/features/inventory/domain/queries';
import {
  EXPIRY_SOURCES,
  ITEM_KINDS,
  ITEM_STATES,
  LOCATIONS,
  MOVEMENT_TYPES,
  MOVEMENT_SYNC_STATUSES,
  SYNC_STATUSES,
  UNITS,
  type InventoryItem,
  type ItemDetailsInput,
  type Product,
} from '@/src/features/inventory/domain/types';
import {
  createItem,
  createProduct,
  deleteItem,
  deleteProduct,
  moveItem,
  updateItem,
  updateProduct,
} from '@/src/features/inventory/domain/useCases';
import {
  buildItemDetailsInput,
  hasFormErrors,
  normalizeProductForm,
  validateItemForm,
  validateProductForm,
  type ItemFormValues,
} from '@/src/features/inventory/domain/validation';
import { MemoryInventoryStore, createTestContext } from '../test-utils/memoryInventoryStore';

const HOUSEHOLD = '11111111-1111-4111-8111-111111111111';

const EMPTY_ITEM_FORM: ItemFormValues = {
  kind: 'INGREDIENT',
  productId: null,
  newProductName: '',
  newProductBarcode: '',
  quantity: '',
  unit: 'UNIT',
  state: 'SEALED',
  purchasedOn: '',
  printedExpiry: '',
  expiresOn: '',
  recipeRef: '',
  portions: '',
};

function productSeed(overrides: Partial<Product> = {}): Product {
  return {
    id: 'product-1',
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
    id: 'item-1',
    householdId: HOUSEHOLD,
    productId: 'product-1',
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
    expiresOn: '2026-07-01',
    expirySource: 'USER',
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

function itemInput(overrides: Partial<ItemDetailsInput> = {}): ItemDetailsInput {
  return {
    kind: 'INGREDIENT',
    productId: 'product-1',
    newProduct: null,
    quantityMilli: 1500,
    unit: 'L',
    state: 'SEALED',
    purchasedOn: null,
    printedExpiry: null,
    expiresOn: null,
    recipeRef: null,
    portions: null,
    ...overrides,
  };
}

describe('dominio de inventario: enums y cantidades', () => {
  it('los enums del dominio coinciden exactamente con el esquema SQLite', () => {
    expect([...LOCATIONS]).toEqual([...SCHEMA_LOCATIONS]);
    expect([...ITEM_STATES]).toEqual([...SCHEMA_ITEM_STATES]);
    expect([...ITEM_KINDS]).toEqual([...SCHEMA_ITEM_KINDS]);
    expect([...UNITS]).toEqual([...SCHEMA_UNITS]);
    expect([...EXPIRY_SOURCES]).toEqual([...SCHEMA_EXPIRY_SOURCES]);
    expect([...MOVEMENT_TYPES]).toEqual([...SCHEMA_MOVEMENT_TYPES]);
    expect([...SYNC_STATUSES]).toEqual([...SCHEMA_SYNC_STATUSES]);
    expect(
      MOVEMENT_SYNC_STATUSES.every((status) =>
        (SYNC_STATUSES as readonly string[]).includes(status),
      ),
    ).toBe(true);
    expect((MOVEMENT_SYNC_STATUSES as readonly string[]).includes('PENDING_DELETE')).toBe(false);
  });

  it('convierte texto decimal a milésimas y rechaza valores inválidos', () => {
    expect(parseQuantityToMilli('1')).toBe(1000);
    expect(parseQuantityToMilli('1.5')).toBe(1500);
    expect(parseQuantityToMilli('0.001')).toBe(1);
    expect(parseQuantityToMilli('12.345')).toBe(12345);
    expect(parseQuantityToMilli('001.050')).toBe(1050);
    expect(parseQuantityToMilli(' 2 ')).toBe(2000);
    expect(parseQuantityToMilli('1,25')).toBe(1250);
    expect(parseQuantityToMilli('999999999.999')).toBe(999_999_999_999);

    expect(parseQuantityToMilli('')).toBeNull();
    expect(parseQuantityToMilli('   ')).toBeNull();
    expect(parseQuantityToMilli('0')).toBeNull();
    expect(parseQuantityToMilli('0.000')).toBeNull();
    expect(parseQuantityToMilli('-1')).toBeNull();
    expect(parseQuantityToMilli('abc')).toBeNull();
    expect(parseQuantityToMilli('1.2345')).toBeNull();
    expect(parseQuantityToMilli('1.2.3')).toBeNull();
    expect(parseQuantityToMilli('.5')).toBeNull();
    expect(parseQuantityToMilli('5.')).toBeNull();
    expect(parseQuantityToMilli('1000000000')).toBeNull();
  });

  it('formatea milésimas sin ceros finales', () => {
    expect(formatMilliToQuantity(1000)).toBe('1');
    expect(formatMilliToQuantity(1500)).toBe('1.5');
    expect(formatMilliToQuantity(1)).toBe('0.001');
    expect(formatMilliToQuantity(1234)).toBe('1.234');
    expect(formatMilliToQuantity(0)).toBe('0');
    expect(formatMilliToQuantity(-1500)).toBe('-1.5');
    expect(formatMilliToQuantity(999_999_999_999)).toBe('999999999.999');
  });

  it('valida cantidades en milésimas', () => {
    expect(isValidQuantityMilli(1)).toBe(true);
    expect(isValidQuantityMilli(999_999_999_999)).toBe(true);
    expect(isValidQuantityMilli(0)).toBe(false);
    expect(isValidQuantityMilli(-5)).toBe(false);
    expect(isValidQuantityMilli(1_000_000_000_000)).toBe(false);
    expect(isValidQuantityMilli(1.5)).toBe(false);
    expect(isValidQuantityMilli(Number.NaN)).toBe(false);
  });
});

describe('validaciones de formularios de inventario', () => {
  it('valida el formulario de producto y normaliza sus campos', () => {
    const empty = validateProductForm({ name: '  ', barcode: '', defaultUnit: 'UNIT' });
    expect(empty.name).toBe('inventory.validation.productNameRequired');
    expect(hasFormErrors(empty)).toBe(true);

    const long = validateProductForm({
      name: 'x'.repeat(121),
      barcode: 'b'.repeat(65),
      defaultUnit: 'UNIT',
    });
    expect(long.name).toBe('inventory.validation.productNameLength');
    expect(long.barcode).toBe('inventory.validation.barcodeLength');

    const valid = validateProductForm({ name: ' Leche ', barcode: ' 123 ', defaultUnit: 'L' });
    expect(hasFormErrors(valid)).toBe(false);
    expect(normalizeProductForm({ name: ' Leche ', barcode: '  ', defaultUnit: 'L' })).toEqual({
      name: 'Leche',
      barcode: null,
      defaultUnit: 'L',
      catalogFoodId: null,
      foodGroup: null,
      isPriority: false,
      minQuantityMilli: null,
    });
    expect(normalizeProductForm({ name: ' Leche ', barcode: ' 123 ', defaultUnit: 'L' })).toEqual({
      name: 'Leche',
      barcode: '123',
      defaultUnit: 'L',
      catalogFoodId: null,
      foodGroup: null,
      isPriority: false,
      minQuantityMilli: null,
    });
    expect(
      normalizeProductForm({
        name: 'Leche',
        barcode: '',
        defaultUnit: 'L',
        catalogFoodId: ' food-1 ',
      }),
    ).toEqual({
      name: 'Leche',
      barcode: null,
      defaultUnit: 'L',
      catalogFoodId: 'food-1',
      foodGroup: null,
      isPriority: false,
      minQuantityMilli: null,
    });
  });

  it('valida cantidad, producto y fechas del formulario de lote', () => {
    const today = '2026-06-15';
    const empty = validateItemForm(EMPTY_ITEM_FORM, { today });
    expect(empty.quantity).toBe('inventory.validation.quantityRequired');
    expect(empty.product).toBe('inventory.validation.productRequired');

    expect(
      validateItemForm({ ...EMPTY_ITEM_FORM, newProductName: 'Leche', quantity: '0' }, { today })
        .quantity,
    ).toBe('inventory.validation.quantityInvalid');
    expect(
      validateItemForm(
        { ...EMPTY_ITEM_FORM, newProductName: 'Leche', quantity: '1.2345' },
        { today },
      ).quantity,
    ).toBe('inventory.validation.quantityInvalid');
    expect(
      validateItemForm({ ...EMPTY_ITEM_FORM, newProductName: 'Leche', quantity: '1' }, { today }),
    ).toEqual({});

    const newProductTooLong = validateItemForm(
      {
        ...EMPTY_ITEM_FORM,
        newProductName: 'x'.repeat(121),
        newProductBarcode: 'b'.repeat(65),
        quantity: '1',
      },
      { today },
    );
    expect(newProductTooLong.newProductName).toBe('inventory.validation.productNameLength');
    expect(newProductTooLong.newProductBarcode).toBe('inventory.validation.barcodeLength');

    const badDates = validateItemForm(
      {
        ...EMPTY_ITEM_FORM,
        productId: 'product-1',
        quantity: '1',
        purchasedOn: '2026-02-30',
        printedExpiry: '1999-12-31',
        expiresOn: '2026-07-01',
      },
      { today },
    );
    expect(badDates.purchasedOn).toBe('inventory.validation.dateInvalid');
    expect(badDates.printedExpiry).toBe('inventory.validation.dateInvalid');
    expect(badDates.expiresOn).toBeUndefined();

    const beforePurchase = validateItemForm(
      {
        ...EMPTY_ITEM_FORM,
        productId: 'product-1',
        quantity: '1',
        purchasedOn: '2026-06-10',
        expiresOn: '2026-06-09',
      },
      { today },
    );
    expect(beforePurchase.expiresOn).toBe('inventory.validation.expiresBeforePurchased');

    const futureTooFar = validateItemForm(
      {
        ...EMPTY_ITEM_FORM,
        productId: 'product-1',
        quantity: '1',
        expiresOn: '2076-06-16',
      },
      { today },
    );
    expect(futureTooFar.expiresOn).toBe('inventory.validation.dateInvalid');
  });

  it('valida notas y raciones solo en platos preparados', () => {
    const today = '2026-06-15';
    const ingredientWithExtras = validateItemForm(
      {
        ...EMPTY_ITEM_FORM,
        productId: 'product-1',
        quantity: '1',
        recipeRef: 'Lentejas',
        portions: '4',
      },
      { today },
    );
    expect(ingredientWithExtras.recipeRef).toBe('inventory.validation.recipeRefNotAllowed');
    expect(ingredientWithExtras.portions).toBe('inventory.validation.portionsNotAllowed');

    const dishWithProduct = validateItemForm(
      {
        ...EMPTY_ITEM_FORM,
        kind: 'PREPARED_DISH',
        productId: 'product-1',
        quantity: '1',
      },
      { today },
    );
    expect(dishWithProduct.product).toBe('inventory.validation.productNotAllowed');

    const badDish = validateItemForm(
      {
        ...EMPTY_ITEM_FORM,
        kind: 'PREPARED_DISH',
        quantity: '1',
        recipeRef: 'x'.repeat(256),
        portions: '1.5',
      },
      { today },
    );
    expect(badDish.recipeRef).toBe('inventory.validation.recipeRefLength');
    expect(badDish.portions).toBe('inventory.validation.portionsInvalid');

    expect(
      validateItemForm(
        {
          ...EMPTY_ITEM_FORM,
          kind: 'PREPARED_DISH',
          quantity: '1',
          recipeRef: 'Lentejas',
          portions: '0',
        },
        { today },
      ).portions,
    ).toBe('inventory.validation.portionsInvalid');

    expect(
      validateItemForm(
        {
          ...EMPTY_ITEM_FORM,
          kind: 'PREPARED_DISH',
          quantity: '1',
          recipeRef: 'Lentejas',
          portions: '4',
        },
        { today },
      ),
    ).toEqual({});
  });

  it('construye el input de dominio desde el formulario', () => {
    const existing = buildItemDetailsInput({
      ...EMPTY_ITEM_FORM,
      productId: 'product-1',
      quantity: '1.25',
      unit: 'KG',
      state: 'OPENED',
      purchasedOn: ' 2026-06-01 ',
      printedExpiry: '',
      expiresOn: '2026-07-01',
    });
    expect(existing).toEqual({
      kind: 'INGREDIENT',
      productId: 'product-1',
      newProduct: null,
      quantityMilli: 1250,
      unit: 'KG',
      state: 'OPENED',
      purchasedOn: '2026-06-01',
      printedExpiry: null,
      expiresOn: '2026-07-01',
      expiryEdited: true,
      recipeRef: null,
      portions: null,
    });

    const quick = buildItemDetailsInput({
      ...EMPTY_ITEM_FORM,
      newProductName: ' Yogur ',
      newProductBarcode: ' 123 ',
      quantity: '2',
      unit: 'UNIT',
    });
    expect(quick.newProduct).toEqual({
      name: 'Yogur',
      barcode: '123',
      defaultUnit: 'UNIT',
      catalogFoodId: null,
      foodGroup: null,
      isPriority: false,
      minQuantityMilli: null,
    });

    const dish = buildItemDetailsInput({
      ...EMPTY_ITEM_FORM,
      kind: 'PREPARED_DISH',
      quantity: '2',
      recipeRef: ' Lentejas ',
      portions: '4',
    });
    expect(dish).toMatchObject({
      kind: 'PREPARED_DISH',
      productId: null,
      newProduct: null,
      recipeRef: 'Lentejas',
      portions: 4,
    });
  });
});

describe('casos de uso de productos', () => {
  let store: MemoryInventoryStore;
  let context: ReturnType<typeof createTestContext>;

  beforeEach(() => {
    store = new MemoryInventoryStore();
    context = createTestContext();
  });

  it('crea un producto local pendiente de sincronizar con unidad y nombre normalizados', () => {
    const product = createProduct(store, context, HOUSEHOLD, {
      name: '  Leche  ',
      barcode: '   ',
      defaultUnit: 'L',
    });

    expect(product).toMatchObject({
      householdId: HOUSEHOLD,
      name: 'Leche',
      barcode: null,
      defaultUnit: 'L',
      isPriority: false,
      minQuantityMilli: null,
      syncStatus: 'PENDING_UPSERT',
      localRevision: 1,
      deletedAt: null,
      rejectedReason: null,
      everSynced: false,
    });
    expect(product.id).toMatch(/^00000000-/);
    expect(product.createdAt).toBe('2026-06-15T10:00:00.000Z');
    expect(product.updatedAt).toBe(product.createdAt);
    expect(store.products.get(product.id)).toEqual(product);
  });

  it('rechaza productos con datos inválidos', () => {
    expect(() => createProduct(store, context, HOUSEHOLD, { name: ' ', defaultUnit: 'L' })).toThrow(
      InventoryError,
    );
    expect(() =>
      createProduct(store, context, HOUSEHOLD, {
        name: 'Leche',
        barcode: 'b'.repeat(65),
        defaultUnit: 'L',
      }),
    ).toThrow(InventoryError);
    expect(() =>
      createProduct(store, context, HOUSEHOLD, {
        name: 'Leche',
        defaultUnit: 'L',
        isPriority: true,
        minQuantityMilli: null,
      }),
    ).toThrow(InventoryError);
    expect(() =>
      createProduct(store, context, HOUSEHOLD, {
        name: 'Leche',
        defaultUnit: 'L',
        isPriority: true,
        minQuantityMilli: 0,
      }),
    ).toThrow(InventoryError);
    expect(store.products.size).toBe(0);
  });

  it('edita un producto y conserva prioridad/mínimo si el formulario no los toca', () => {
    store.products.set(
      'product-1',
      productSeed({ isPriority: true, minQuantityMilli: 2000, localRevision: 2 }),
    );

    const updated = updateProduct(store, context, HOUSEHOLD, 'product-1', {
      name: ' Leche entera ',
      barcode: ' 123 ',
      defaultUnit: 'L',
    });

    expect(updated.name).toBe('Leche entera');
    expect(updated.barcode).toBe('123');
    expect(updated.isPriority).toBe(true);
    expect(updated.minQuantityMilli).toBe(2000);
    expect(updated.createdAt).toBe('2026-01-01T10:00:00.000Z');
    expect(updated.updatedAt).toBe('2026-06-15T10:00:00.000Z');
    expect(updated.syncStatus).toBe('PENDING_UPSERT');
    expect(updated.localRevision).toBe(3);
    expect(updated.catalogFoodId).toBeNull();
    expect(store.products.get('product-1')).toEqual(updated);
  });

  it('no edita productos inexistentes o borrados', () => {
    store.products.set('product-1', productSeed({ deletedAt: '2026-02-01T00:00:00.000Z' }));
    expect(() =>
      updateProduct(store, context, HOUSEHOLD, 'product-1', { name: 'X', defaultUnit: 'L' }),
    ).toThrow(InventoryError);
    expect(() =>
      updateProduct(store, context, HOUSEHOLD, 'missing', { name: 'X', defaultUnit: 'L' }),
    ).toThrow(InventoryError);
  });

  it('borra físicamente un producto nunca sincronizado y sin lotes activos', () => {
    store.products.set(
      'product-1',
      productSeed({ syncStatus: 'PENDING_UPSERT', localRevision: 1, everSynced: false }),
    );

    const result = deleteProduct(store, context, HOUSEHOLD, 'product-1');

    expect(result).toEqual({ mode: 'hard' });
    expect(store.products.has('product-1')).toBe(false);
  });

  it('borra lógicamente un producto ya sincronizado aunque se haya editado antes', () => {
    store.products.set(
      'product-1',
      productSeed({ syncStatus: 'PENDING_UPSERT', localRevision: 3, everSynced: true }),
    );

    const result = deleteProduct(store, context, HOUSEHOLD, 'product-1');

    expect(result.mode).toBe('soft');
    expect(store.products.get('product-1')).toMatchObject({
      syncStatus: 'PENDING_DELETE',
      localRevision: 4,
      everSynced: true,
    });
  });

  it('borra lógicamente un producto ya sincronizado', () => {
    store.products.set('product-1', productSeed());
    store.items.set(
      'item-old',
      itemSeed({ id: 'item-old', deletedAt: '2026-02-01T00:00:00.000Z' }),
    );

    const result = deleteProduct(store, context, HOUSEHOLD, 'product-1');

    expect(result.mode).toBe('soft');
    const product = store.products.get('product-1');
    expect(product).toMatchObject({
      deletedAt: '2026-06-15T10:00:00.000Z',
      updatedAt: '2026-06-15T10:00:00.000Z',
      syncStatus: 'PENDING_DELETE',
      localRevision: 1,
      rejectedReason: null,
    });
  });

  it('rechaza borrar un producto con lotes activos sin tocar la fila', () => {
    const product = productSeed();
    store.products.set('product-1', product);
    store.items.set('item-1', itemSeed());
    store.movements.set('movement-1', {
      id: 'movement-1',
      householdId: HOUSEHOLD,
      itemId: 'item-1',
      userId: null,
      type: 'ADD',
      quantityDeltaMilli: 1000,
      fromLocation: null,
      toLocation: 'FRIDGE',
      reason: null,
      createdAt: '2026-01-02T10:00:00.000Z',
      syncStatus: 'SYNCED',
      rejectedReason: null,
    });

    expect(() => deleteProduct(store, context, HOUSEHOLD, 'product-1')).toThrow(InventoryError);
    try {
      deleteProduct(store, context, HOUSEHOLD, 'product-1');
    } catch (error) {
      expect(inventoryErrorKey(error)).toBe('inventory.errors.productHasActiveItems');
    }
    expect(store.products.get('product-1')).toEqual(product);
    expect(store.countPendingChanges(HOUSEHOLD)).toBe(0);
  });
});

describe('casos de uso de lotes', () => {
  let store: MemoryInventoryStore;
  let context: ReturnType<typeof createTestContext>;

  beforeEach(() => {
    store = new MemoryInventoryStore();
    store.products.set('product-1', productSeed());
    context = createTestContext();
  });

  it('crea un lote de ingrediente con movimiento ADD en la misma transacción', () => {
    const result = createItem(store, context, HOUSEHOLD, 'FRIDGE', {
      ...itemInput(),
      quantityMilli: 2000,
      purchasedOn: '2026-06-10',
      printedExpiry: '2026-12-01',
      expiresOn: '2026-12-31',
    });

    expect(result.item).toMatchObject({
      householdId: HOUSEHOLD,
      productId: 'product-1',
      kind: 'INGREDIENT',
      quantityMilli: 2000,
      unit: 'L',
      location: 'FRIDGE',
      state: 'SEALED',
      purchasedOn: '2026-06-10',
      printedExpiry: '2026-12-01',
      expiresOn: '2026-12-31',
      expirySource: 'USER',
      recipeRef: null,
      portions: null,
      deletedAt: null,
      syncStatus: 'PENDING_UPSERT',
      localRevision: 1,
      rejectedReason: null,
      everSynced: false,
    });
    expect(result.item.locationSince).toBe(result.item.createdAt);
    expect(result.item.updatedAt).toBe(result.item.createdAt);
    expect(result.movement).toMatchObject({
      householdId: HOUSEHOLD,
      itemId: result.item.id,
      userId: null,
      type: 'ADD',
      quantityDeltaMilli: 2000,
      fromLocation: null,
      toLocation: 'FRIDGE',
      reason: null,
      createdAt: result.item.createdAt,
      syncStatus: 'PENDING_UPSERT',
      rejectedReason: null,
    });
    expect(store.items.get(result.item.id)).toEqual(result.item);
    expect(store.movements.get(result.movement.id)).toEqual(result.movement);
  });

  it('sin caducidad guarda expiresOn y expirySource como null', () => {
    const result = createItem(store, context, HOUSEHOLD, 'PANTRY', {
      ...itemInput(),
      productId: 'product-1',
      expiresOn: null,
    });
    expect(result.item.expiresOn).toBeNull();
    expect(result.item.expirySource).toBeNull();
  });

  it('crea producto y lote juntos al usar la creación rápida de producto', () => {
    const result = createItem(store, context, HOUSEHOLD, 'PANTRY', {
      ...itemInput({
        productId: null,
        newProduct: { name: ' Yogur ', barcode: ' 750 ', defaultUnit: 'KG' },
        unit: 'UNIT',
        quantityMilli: 500,
      }),
    });

    expect(result.product).toMatchObject({
      householdId: HOUSEHOLD,
      name: 'Yogur',
      barcode: '750',
      defaultUnit: 'UNIT',
      isPriority: false,
      minQuantityMilli: null,
      syncStatus: 'PENDING_UPSERT',
      localRevision: 1,
    });
    expect(result.item.productId).toBe(result.product?.id);
    expect(store.products.get(result.product!.id)).toEqual(result.product);
    expect(store.items.get(result.item.id)).toEqual(result.item);
    expect(store.movements.get(result.movement.id)).toEqual(result.movement);
  });

  it('permite platos preparados sin producto con notas y raciones', () => {
    const result = createItem(store, context, HOUSEHOLD, 'FREEZER', {
      ...itemInput({
        kind: 'PREPARED_DISH',
        productId: null,
        newProduct: null,
        recipeRef: '  Lentejas  ',
        portions: 4,
      }),
    });

    expect(result.product).toBeNull();
    expect(result.item).toMatchObject({
      kind: 'PREPARED_DISH',
      productId: null,
      recipeRef: 'Lentejas',
      portions: 4,
      location: 'FREEZER',
    });
    expect(store.items.size).toBe(1);
  });

  it('rechaza combinaciones inválidas al crear lotes', () => {
    expect(() =>
      createItem(store, context, HOUSEHOLD, 'FRIDGE', itemInput({ productId: 'missing' })),
    ).toThrow(InventoryError);
    expect(() =>
      createItem(
        store,
        context,
        HOUSEHOLD,
        'FRIDGE',
        itemInput({ productId: null, newProduct: null }),
      ),
    ).toThrow(InventoryError);
    expect(() =>
      createItem(
        store,
        context,
        HOUSEHOLD,
        'FRIDGE',
        itemInput({
          productId: 'product-1',
          newProduct: { name: 'Leche', defaultUnit: 'L' },
        }),
      ),
    ).toThrow(InventoryError);
    expect(() =>
      createItem(
        store,
        context,
        HOUSEHOLD,
        'FRIDGE',
        itemInput({ kind: 'PREPARED_DISH', productId: 'product-1', newProduct: null }),
      ),
    ).toThrow(InventoryError);
    expect(() =>
      createItem(store, context, HOUSEHOLD, 'FRIDGE', itemInput({ recipeRef: 'Notas' })),
    ).toThrow(InventoryError);
    expect(() =>
      createItem(store, context, HOUSEHOLD, 'FRIDGE', itemInput({ portions: 2 })),
    ).toThrow(InventoryError);
    expect(() =>
      createItem(store, context, HOUSEHOLD, 'FRIDGE', itemInput({ quantityMilli: 0 })),
    ).toThrow(InventoryError);
    expect(() =>
      createItem(store, context, HOUSEHOLD, 'FRIDGE', itemInput({ quantityMilli: 1.5 })),
    ).toThrow(InventoryError);
    expect(() =>
      createItem(
        store,
        context,
        HOUSEHOLD,
        'FRIDGE',
        itemInput({ purchasedOn: '2026-06-10', expiresOn: '2026-06-09' }),
      ),
    ).toThrow(InventoryError);
    expect(() =>
      createItem(store, context, HOUSEHOLD, 'FRIDGE', itemInput({ expiresOn: '2026-02-30' })),
    ).toThrow(InventoryError);
    expect(() => createItem(store, context, HOUSEHOLD, 'GARAGE' as 'PANTRY', itemInput())).toThrow(
      InventoryError,
    );
    expect(store.items.size).toBe(0);
    expect(store.movements.size).toBe(0);
  });

  it('rechaza productos borrados lógicamente al crear lotes', () => {
    store.products.set('product-1', productSeed({ deletedAt: '2026-02-01T00:00:00.000Z' }));
    expect(() => createItem(store, context, HOUSEHOLD, 'FRIDGE', itemInput())).toThrow(
      InventoryError,
    );
  });

  it('edita un lote generando ADJUST con la diferencia y sin cambiar ubicación', () => {
    store.items.set('item-1', itemSeed({ syncStatus: 'REJECTED', rejectedReason: 'X' }));

    const result = updateItem(store, context, HOUSEHOLD, 'item-1', {
      ...itemInput({
        quantityMilli: 2500,
        state: 'OPENED',
        expiresOn: '2026-08-01',
      }),
    });

    expect(result.item).toMatchObject({
      id: 'item-1',
      quantityMilli: 2500,
      state: 'OPENED',
      expiresOn: '2026-08-01',
      expirySource: 'USER',
      location: 'FRIDGE',
      locationSince: '2026-01-02T10:00:00.000Z',
      createdAt: '2026-01-02T10:00:00.000Z',
      updatedAt: '2026-06-15T10:00:00.000Z',
      syncStatus: 'PENDING_UPSERT',
      localRevision: 1,
      rejectedReason: null,
    });
    expect(result.movement).toMatchObject({
      type: 'ADJUST',
      quantityDeltaMilli: 1500,
      fromLocation: null,
      toLocation: null,
      syncStatus: 'PENDING_UPSERT',
    });
    expect(store.items.get('item-1')).toEqual(result.item);
  });

  it('editar sin cambios de cantidad genera ADJUST con delta 0 y permite limpiar caducidad', () => {
    store.items.set(
      'item-1',
      itemSeed({ quantityMilli: 1000, expiresOn: null, expirySource: null }),
    );

    const result = updateItem(store, context, HOUSEHOLD, 'item-1', {
      ...itemInput({
        quantityMilli: 1000,
        printedExpiry: '2026-09-01',
        expiresOn: null,
        expiryEdited: true,
      }),
    });

    expect(result.movement.quantityDeltaMilli).toBe(0);
    expect(result.item.expiresOn).toBeNull();
    expect(result.item.expirySource).toBeNull();
    expect(result.item.printedExpiry).toBe('2026-09-01');
  });

  it('editar un lote puede crear un producto nuevo en la misma operación', () => {
    store.items.set('item-1', itemSeed());

    const result = updateItem(store, context, HOUSEHOLD, 'item-1', {
      ...itemInput({
        productId: null,
        newProduct: { name: 'Nata', defaultUnit: 'ML' },
        unit: 'ML',
      }),
    });

    expect(result.product?.name).toBe('Nata');
    expect(result.product?.defaultUnit).toBe('ML');
    expect(result.item.productId).toBe(result.product?.id);
    expect(store.products.get(result.product!.id)).toEqual(result.product);
    expect(result.movement.type).toBe('ADJUST');
  });

  it('no edita lotes inexistentes o borrados', () => {
    expect(() => updateItem(store, context, HOUSEHOLD, 'missing', itemInput())).toThrow(
      InventoryError,
    );
    store.items.set('item-1', itemSeed({ deletedAt: '2026-02-01T00:00:00.000Z' }));
    expect(() => updateItem(store, context, HOUSEHOLD, 'item-1', itemInput())).toThrow(
      InventoryError,
    );
  });

  it('mueve un lote con movimiento MOVE, actualiza location_since y recalcula la caducidad', () => {
    store.items.set('item-1', itemSeed({ expiresOn: '2026-07-01', expirySource: 'USER' }));

    // Sin reglas de vida útil en el contexto, el recálculo deja la fecha vacía.
    const result = moveItem(store, context, HOUSEHOLD, 'item-1', 'FREEZER');

    expect(result.item).toMatchObject({
      location: 'FREEZER',
      locationSince: '2026-06-15T10:00:00.000Z',
      updatedAt: '2026-06-15T10:00:00.000Z',
      expiresOn: null,
      expirySource: null,
      syncStatus: 'PENDING_UPSERT',
      localRevision: 1,
    });
    expect(result.movement).toMatchObject({
      type: 'MOVE',
      quantityDeltaMilli: null,
      fromLocation: 'FRIDGE',
      toLocation: 'FREEZER',
      createdAt: '2026-06-15T10:00:00.000Z',
    });
  });

  it('rechaza mover a la misma ubicación o desde un lote inválido', () => {
    store.items.set('item-1', itemSeed());
    expect(() => moveItem(store, context, HOUSEHOLD, 'item-1', 'FRIDGE')).toThrow(InventoryError);
    try {
      moveItem(store, context, HOUSEHOLD, 'item-1', 'FRIDGE');
    } catch (error) {
      expect(inventoryErrorKey(error)).toBe('inventory.errors.sameLocation');
    }
    expect(() => moveItem(store, context, HOUSEHOLD, 'missing', 'PANTRY')).toThrow(InventoryError);
    expect(() => moveItem(store, context, HOUSEHOLD, 'item-1', 'GARAGE' as 'PANTRY')).toThrow(
      InventoryError,
    );
  });

  it('borra físicamente un lote nunca sincronizado junto con sus movimientos', () => {
    store.items.set(
      'item-1',
      itemSeed({ syncStatus: 'PENDING_UPSERT', localRevision: 1, everSynced: false }),
    );
    store.movements.set('movement-1', {
      id: 'movement-1',
      householdId: HOUSEHOLD,
      itemId: 'item-1',
      userId: null,
      type: 'ADD',
      quantityDeltaMilli: 1000,
      fromLocation: null,
      toLocation: 'FRIDGE',
      reason: null,
      createdAt: '2026-01-02T10:00:00.000Z',
      syncStatus: 'PENDING_UPSERT',
      rejectedReason: null,
    });

    const result = deleteItem(store, context, HOUSEHOLD, 'item-1');

    expect(result).toEqual({ mode: 'hard' });
    expect(store.items.has('item-1')).toBe(false);
    expect(store.movements.size).toBe(0);
  });

  it('borra lógicamente un lote ya sincronizado aunque esté editado pendiente de push', () => {
    store.items.set(
      'item-1',
      itemSeed({ syncStatus: 'PENDING_UPSERT', localRevision: 2, everSynced: true }),
    );

    const result = deleteItem(store, context, HOUSEHOLD, 'item-1');

    expect(result.mode).toBe('soft');
    expect(store.items.get('item-1')).toMatchObject({
      syncStatus: 'PENDING_DELETE',
      localRevision: 3,
      everSynced: true,
    });
  });

  it('borra lógicamente un lote ya sincronizado sin crear movimiento', () => {
    store.items.set('item-1', itemSeed());

    const result = deleteItem(store, context, HOUSEHOLD, 'item-1');

    expect(result.mode).toBe('soft');
    expect(store.items.get('item-1')).toMatchObject({
      deletedAt: '2026-06-15T10:00:00.000Z',
      updatedAt: '2026-06-15T10:00:00.000Z',
      syncStatus: 'PENDING_DELETE',
      localRevision: 1,
      rejectedReason: null,
    });
    expect(store.movements.size).toBe(0);
  });

  it('rechaza borrar lotes inexistentes o ya borrados', () => {
    expect(() => deleteItem(store, context, HOUSEHOLD, 'missing')).toThrow(InventoryError);
    store.items.set('item-1', itemSeed({ deletedAt: '2026-02-01T00:00:00.000Z' }));
    expect(() => deleteItem(store, context, HOUSEHOLD, 'item-1')).toThrow(InventoryError);
  });
});

describe('consultas y estado provisional', () => {
  it('filtra por ubicación, busca por producto o notas y ordena por caducidad', () => {
    const store = new MemoryInventoryStore();
    store.products.set('product-1', productSeed({ name: 'Manzana' }));
    store.products.set('product-2', productSeed({ id: 'product-2', name: 'Leche' }));
    store.items.set(
      'late',
      itemSeed({ id: 'late', productId: 'product-2', expiresOn: '2026-08-01' }),
    );
    store.items.set(
      'none',
      itemSeed({
        id: 'none',
        productId: null,
        kind: 'PREPARED_DISH',
        recipeRef: 'Lentejas',
        expiresOn: null,
        expirySource: null,
        location: 'PANTRY',
      }),
    );
    store.items.set(
      'soon',
      itemSeed({ id: 'soon', productId: 'product-1', expiresOn: '2026-07-01', location: 'PANTRY' }),
    );
    store.items.set(
      'deleted',
      itemSeed({
        id: 'deleted',
        productId: 'product-1',
        location: 'PANTRY',
        deletedAt: '2026-02-01T00:00:00.000Z',
      }),
    );

    const fridge = listVisibleItems(store, HOUSEHOLD, 'FRIDGE');
    expect(fridge.map((entry) => entry.item.id)).toEqual(['late']);
    expect(fridge[0].productName).toBe('Leche');

    const pantry = listVisibleItems(store, HOUSEHOLD, 'PANTRY');
    expect(pantry.map((entry) => entry.item.id)).toEqual(['soon', 'none']);
    expect(pantry[1].productName).toBeNull();

    expect(
      listVisibleItems(store, HOUSEHOLD, 'PANTRY', 'manz').map((entry) => entry.item.id),
    ).toEqual(['soon']);
    expect(
      listVisibleItems(store, HOUSEHOLD, 'PANTRY', 'lente').map((entry) => entry.item.id),
    ).toEqual(['none']);
    expect(listVisibleItems(store, HOUSEHOLD, 'PANTRY', 'nada')).toEqual([]);
  });

  it('calcula el estado provisional de sincronización', () => {
    expect(provisionalSyncStatus(0, true)).toBe('up_to_date');
    expect(provisionalSyncStatus(3, true)).toBe('pending');
    expect(provisionalSyncStatus(0, false)).toBe('offline');
    expect(provisionalSyncStatus(3, false)).toBe('offline');
  });

  it('traduce los errores de dominio y deja un fallback para desconocidos', () => {
    expect(inventoryErrorKey(new InventoryError('product_has_active_items'))).toBe(
      'inventory.errors.productHasActiveItems',
    );
    expect(
      inventoryErrorKey(new InventoryError('validation', 'inventory.validation.quantityInvalid')),
    ).toBe('inventory.validation.quantityInvalid');
    expect(inventoryErrorKey(new Error('boom'))).toBe('errors.unknown');
  });
});
