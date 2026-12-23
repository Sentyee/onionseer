import {
  itemFromRow,
  itemToRow,
  itemUpdateSet,
  movementFromRow,
  movementToRow,
  productFromRow,
  productToRow,
  productUpdateSet,
} from '@/src/features/inventory/data/mappers';
import type {
  InventoryItem,
  InventoryMovement,
  Product,
} from '@/src/features/inventory/domain/types';

const HOUSEHOLD = '11111111-1111-4111-8111-111111111111';

const PRODUCT: Product = {
  id: 'p1',
  householdId: HOUSEHOLD,
  catalogFoodId: null,
  name: 'Leche',
  barcode: '123',
  foodGroup: null,
  defaultUnit: 'L',
  isPriority: true,
  minQuantityMilli: 1500,
  createdAt: '2026-01-01T10:00:00.000Z',
  updatedAt: '2026-01-02T10:00:00.000Z',
  deletedAt: null,
  syncStatus: 'PENDING_UPSERT',
  localRevision: 2,
  rejectedReason: null,
  everSynced: true,
};

const ITEM: InventoryItem = {
  id: 'i1',
  householdId: HOUSEHOLD,
  productId: 'p1',
  kind: 'INGREDIENT',
  quantityMilli: 1250,
  unit: 'L',
  location: 'FRIDGE',
  state: 'OPENED',
  purchasedOn: '2026-06-01',
  printedExpiry: '2026-12-01',
  locationSince: '2026-06-02T10:00:00.000Z',
  openedAt: '2026-06-02T11:00:00.000Z',
  thawedAt: null,
  expiresOn: '2026-12-31',
  expirySource: 'USER',
  recipeRef: null,
  portions: null,
  createdAt: '2026-06-02T10:00:00.000Z',
  updatedAt: '2026-06-03T10:00:00.000Z',
  deletedAt: null,
  syncStatus: 'PENDING_DELETE',
  localRevision: 3,
  rejectedReason: 'NOT_FOUND',
  everSynced: true,
};

const MOVEMENT: InventoryMovement = {
  id: 'm1',
  householdId: HOUSEHOLD,
  itemId: 'i1',
  userId: null,
  type: 'ADJUST',
  quantityDeltaMilli: -250,
  fromLocation: null,
  toLocation: null,
  reason: null,
  createdAt: '2026-06-03T10:00:00.000Z',
  syncStatus: 'PENDING_UPSERT',
  rejectedReason: null,
};

describe('mappers del repositorio local', () => {
  it('convierte producto ida y vuelta sin perder campos', () => {
    const row = productToRow(PRODUCT);
    expect(productFromRow(row)).toEqual(PRODUCT);
    const updateSet = productUpdateSet(PRODUCT);
    expect('id' in updateSet).toBe(false);
    expect(updateSet.localRevision).toBe(2);
  });

  it('convierte lote ida y vuelta incluyendo milésimas y fechas', () => {
    const row = itemToRow(ITEM);
    expect(row.quantityMilli).toBe(1250);
    expect(itemFromRow(row)).toEqual(ITEM);
    const updateSet = itemUpdateSet(ITEM);
    expect('id' in updateSet).toBe(false);
    expect(updateSet.syncStatus).toBe('PENDING_DELETE');
  });

  it('convierte movimiento ida y vuelta y rechaza un estado imposible', () => {
    const row = movementToRow(MOVEMENT);
    expect(movementFromRow(row)).toEqual(MOVEMENT);
    expect(() => movementFromRow({ ...row, syncStatus: 'PENDING_DELETE' })).toThrow();
  });
});
