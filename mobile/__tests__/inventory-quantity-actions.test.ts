import { InventoryError } from '@/src/features/inventory/domain/errors';
import type {
  InventoryItem,
  InventoryMovement,
  Product,
} from '@/src/features/inventory/domain/types';
import { consumeItem, discardItem, updateProduct } from '@/src/features/inventory/domain/useCases';
import {
  hasFormErrors,
  normalizeProductForm,
  validateDiscardReason,
  validateProductForm,
  validateQuantityToUse,
} from '@/src/features/inventory/domain/validation';
import { MemoryInventoryStore, createTestContext } from '../test-utils/memoryInventoryStore';

const HOUSEHOLD = '11111111-1111-4111-8111-111111111111';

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

function movementSeed(overrides: Partial<InventoryMovement> = {}): InventoryMovement {
  return {
    id: 'mov-old',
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
    ...overrides,
  };
}

describe('casos de uso: consumir y descartar cantidad', () => {
  let store: MemoryInventoryStore;
  let context: ReturnType<typeof createTestContext>;

  beforeEach(() => {
    store = new MemoryInventoryStore();
    context = createTestContext();
  });

  it('consumir parcialmente reduce la cantidad y genera CONSUME con delta negativo', () => {
    store.items.set('item-1', itemSeed({ quantityMilli: 1500, localRevision: 2 }));

    const result = consumeItem(store, context, HOUSEHOLD, 'item-1', 500);
    if (result.mode !== 'updated') {
      throw new Error('Expected updated');
    }

    expect(result.mode).toBe('updated');
    expect(result.item).toMatchObject({
      quantityMilli: 1000,
      syncStatus: 'PENDING_UPSERT',
      localRevision: 3,
      deletedAt: null,
      rejectedReason: null,
      updatedAt: '2026-06-15T10:00:00.000Z',
    });
    expect(store.items.get('item-1')).toEqual(result.item);
    expect(result.movement).toMatchObject({
      type: 'CONSUME',
      quantityDeltaMilli: -500,
      reason: null,
      fromLocation: null,
      toLocation: null,
      syncStatus: 'PENDING_UPSERT',
    });
    expect(store.movements.get(result.movement.id)).toEqual(result.movement);
  });

  it('consumir lo último de un lote sincronizado lo marca PENDING_DELETE y guarda el movimiento', () => {
    store.items.set('item-1', itemSeed({ syncStatus: 'PENDING_UPSERT', localRevision: 2 }));

    const result = consumeItem(store, context, HOUSEHOLD, 'item-1', 1000);
    if (result.mode !== 'soft_deleted') {
      throw new Error('Expected soft_deleted');
    }

    expect(result.mode).toBe('soft_deleted');
    expect(result.item).toMatchObject({
      quantityMilli: 0,
      syncStatus: 'PENDING_DELETE',
      localRevision: 3,
      rejectedReason: null,
    });
    expect(result.item.deletedAt).toBe('2026-06-15T10:00:00.000Z');
    expect(result.movement).toMatchObject({
      type: 'CONSUME',
      quantityDeltaMilli: -1000,
    });
    expect(store.movements.has(result.movement.id)).toBe(true);
    expect(() => consumeItem(store, context, HOUSEHOLD, 'item-1', 1)).toThrow(InventoryError);
  });

  it('consumir lo último de un lote nunca sincronizado lo borra físicamente con sus movimientos', () => {
    store.items.set(
      'item-1',
      itemSeed({ syncStatus: 'PENDING_UPSERT', localRevision: 1, everSynced: false }),
    );
    store.movements.set('mov-old', movementSeed());

    const result = consumeItem(store, context, HOUSEHOLD, 'item-1', 1000);

    expect(result).toEqual({ mode: 'hard_deleted', item: null, movement: null });
    expect(store.items.has('item-1')).toBe(false);
    expect(store.movements.size).toBe(0);
  });

  it('rechaza consumir más de lo disponible, cantidades inválidas y lotes ausentes o borrados', () => {
    store.items.set('item-1', itemSeed({ quantityMilli: 500 }));

    expect(() => consumeItem(store, context, HOUSEHOLD, 'item-1', 501)).toThrow(
      expect.objectContaining({ code: 'insufficient_quantity' }),
    );
    expect(() => consumeItem(store, context, HOUSEHOLD, 'item-1', 0)).toThrow(
      expect.objectContaining({ code: 'validation' }),
    );
    expect(() => consumeItem(store, context, HOUSEHOLD, 'item-1', -1)).toThrow(InventoryError);
    expect(store.items.get('item-1')?.quantityMilli).toBe(500);
    expect(store.movements.size).toBe(0);

    expect(() => consumeItem(store, context, HOUSEHOLD, 'missing', 1)).toThrow(
      expect.objectContaining({ code: 'item_not_found' }),
    );
    store.items.set('item-2', itemSeed({ id: 'item-2', deletedAt: '2026-06-01T00:00:00.000Z' }));
    expect(() => consumeItem(store, context, HOUSEHOLD, 'item-2', 1)).toThrow(
      expect.objectContaining({ code: 'item_not_found' }),
    );
  });

  it('descartar exige motivo, lo recorta y genera DISCARD con delta negativo', () => {
    store.items.set('item-1', itemSeed({ quantityMilli: 1500 }));

    expect(() => discardItem(store, context, HOUSEHOLD, 'item-1', 500, '   ')).toThrow(
      expect.objectContaining({
        code: 'validation',
        key: 'inventory.validation.discardReasonRequired',
      }),
    );
    expect(() => discardItem(store, context, HOUSEHOLD, 'item-1', 500, 'x'.repeat(256))).toThrow(
      expect.objectContaining({
        code: 'validation',
        key: 'inventory.validation.discardReasonLength',
      }),
    );
    expect(store.items.get('item-1')?.quantityMilli).toBe(1500);

    const result = discardItem(store, context, HOUSEHOLD, 'item-1', 700, '  Caducado  ');

    expect(result.mode).toBe('updated');
    expect(result.item).toMatchObject({ quantityMilli: 800, syncStatus: 'PENDING_UPSERT' });
    expect(result.movement).toMatchObject({
      type: 'DISCARD',
      quantityDeltaMilli: -700,
      reason: 'Caducado',
      syncStatus: 'PENDING_UPSERT',
    });
  });

  it('descartar todo un lote sincronizado lo borra lógicamente y uno nunca sincronizado físicamente', () => {
    store.items.set('item-1', itemSeed({ quantityMilli: 500 }));
    const soft = discardItem(store, context, HOUSEHOLD, 'item-1', 500, 'Malo');
    expect(soft.mode).toBe('soft_deleted');
    expect(soft.item).toMatchObject({
      quantityMilli: 0,
      syncStatus: 'PENDING_DELETE',
      deletedAt: '2026-06-15T10:00:00.000Z',
    });
    expect(soft.movement).toMatchObject({
      type: 'DISCARD',
      quantityDeltaMilli: -500,
      reason: 'Malo',
    });

    store.items.set(
      'item-2',
      itemSeed({
        id: 'item-2',
        quantityMilli: 500,
        syncStatus: 'PENDING_UPSERT',
        everSynced: false,
      }),
    );
    store.movements.set('mov-item-2', movementSeed({ id: 'mov-item-2', itemId: 'item-2' }));
    const hard = discardItem(store, context, HOUSEHOLD, 'item-2', 500, 'Malo');
    expect(hard).toEqual({ mode: 'hard_deleted', item: null, movement: null });
    expect(store.items.has('item-2')).toBe(false);
    expect(store.movements.has('mov-item-2')).toBe(false);
  });

  it('también rechaza descartar más de lo disponible', () => {
    store.items.set('item-1', itemSeed({ quantityMilli: 200 }));
    expect(() => discardItem(store, context, HOUSEHOLD, 'item-1', 300, 'Malo')).toThrow(
      expect.objectContaining({ code: 'insufficient_quantity' }),
    );
    expect(store.items.get('item-1')?.quantityMilli).toBe(200);
  });
});

describe('prioridad y mínimo en productos', () => {
  let store: MemoryInventoryStore;
  let context: ReturnType<typeof createTestContext>;

  beforeEach(() => {
    store = new MemoryInventoryStore();
    context = createTestContext();
  });

  it('exige un mínimo válido mayor que 0 cuando el producto es prioritario', () => {
    const base = { name: 'Leche', barcode: '', defaultUnit: 'L' as const };

    expect(validateProductForm({ ...base, isPriority: true, minQuantity: '' })).toMatchObject({
      minQuantity: 'inventory.validation.minQuantityRequired',
    });
    expect(
      hasFormErrors(validateProductForm({ ...base, isPriority: true, minQuantity: '  ' })),
    ).toBe(true);
    expect(validateProductForm({ ...base, isPriority: true, minQuantity: '0' })).toMatchObject({
      minQuantity: 'inventory.validation.minQuantityInvalid',
    });
    expect(validateProductForm({ ...base, isPriority: true, minQuantity: '1.2345' })).toMatchObject(
      { minQuantity: 'inventory.validation.minQuantityInvalid' },
    );
    expect(validateProductForm({ ...base, isPriority: true, minQuantity: '2' })).toEqual({});
    expect(validateProductForm(base)).toEqual({});
  });

  it('normaliza prioridad y mínimo solo cuando es prioritario', () => {
    expect(
      normalizeProductForm({
        name: ' Leche ',
        barcode: '',
        defaultUnit: 'L',
        isPriority: true,
        minQuantity: ' 2 ',
      }),
    ).toEqual({
      name: 'Leche',
      barcode: null,
      defaultUnit: 'L',
      catalogFoodId: null,
      foodGroup: null,
      isPriority: true,
      minQuantityMilli: 2000,
    });
    expect(
      normalizeProductForm({
        name: 'Leche',
        barcode: '',
        defaultUnit: 'L',
        isPriority: false,
        minQuantity: '2',
      }),
    ).toMatchObject({ isPriority: false, minQuantityMilli: null });
  });

  it('desactivar la prioridad limpia el mínimo al editar y lo conserva si no se cambia', () => {
    store.products.set(
      'product-1',
      productSeed({ isPriority: true, minQuantityMilli: 2000, localRevision: 1 }),
    );
    const kept = updateProduct(store, context, HOUSEHOLD, 'product-1', {
      name: 'Leche',
      defaultUnit: 'L',
      isPriority: true,
      minQuantityMilli: 2000,
    });
    expect(kept).toMatchObject({ isPriority: true, minQuantityMilli: 2000, localRevision: 2 });

    const cleared = updateProduct(store, context, HOUSEHOLD, 'product-1', {
      name: 'Leche',
      defaultUnit: 'L',
      isPriority: false,
      minQuantityMilli: null,
    });
    expect(cleared).toMatchObject({ isPriority: false, minQuantityMilli: null, localRevision: 3 });
  });

  it('valida la cantidad a consumir/descartar frente a lo que queda y el motivo de descarte', () => {
    expect(validateQuantityToUse('', 1000)).toEqual({
      quantityMilli: null,
      error: 'inventory.validation.quantityRequired',
    });
    expect(validateQuantityToUse('abc', 1000).error).toBe('inventory.validation.quantityInvalid');
    expect(validateQuantityToUse('1.001', 1000).error).toBe(
      'inventory.validation.quantityExceedsRemaining',
    );
    expect(validateQuantityToUse('0.5', 1000)).toEqual({ quantityMilli: 500, error: null });
    expect(validateQuantityToUse('1', 1000)).toEqual({ quantityMilli: 1000, error: null });

    expect(validateDiscardReason('  ')).toBe('inventory.validation.discardReasonRequired');
    expect(validateDiscardReason('x'.repeat(256))).toBe('inventory.validation.discardReasonLength');
    expect(validateDiscardReason(' Caducado ')).toBeNull();
  });
});
