import {
  shoppingItemFromRow,
  shoppingItemToRow,
  shoppingItemUpdateSet,
} from '@/src/features/shopping/data/mappers';
import type { ShoppingItem } from '@/src/features/shopping/domain/types';

const HOUSEHOLD = '11111111-1111-4111-8111-111111111111';

const SHOPPING_ITEM: ShoppingItem = {
  id: 's1',
  householdId: HOUSEHOLD,
  productId: 'p1',
  name: 'Leche',
  quantityMilli: 1250,
  unit: 'L',
  source: 'MANUAL',
  status: 'PENDING',
  addedBy: 'u1',
  boughtBy: null,
  boughtAt: null,
  createdAt: '2026-06-01T10:00:00.000Z',
  updatedAt: '2026-06-02T10:00:00.000Z',
  deletedAt: null,
  syncStatus: 'PENDING_UPSERT',
  localRevision: 3,
  rejectedReason: 'SHOPPING_ITEM_DUPLICATE',
  everSynced: false,
};

describe('mapper local de shopping_items', () => {
  it('convierte ida y vuelta conservando metadatos de sync', () => {
    const row = shoppingItemToRow(SHOPPING_ITEM);
    expect(shoppingItemFromRow(row)).toEqual(SHOPPING_ITEM);
    const updateSet = shoppingItemUpdateSet(SHOPPING_ITEM);
    expect('id' in updateSet).toBe(false);
    expect(updateSet.localRevision).toBe(3);
    expect(updateSet.syncStatus).toBe('PENDING_UPSERT');
  });
});
