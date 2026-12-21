import type {
  InventoryContext,
  InventoryItem,
  InventoryMovement,
  InventoryStore,
  Location,
  Product,
} from '@/src/features/inventory/domain/types';

/** Repositorio en memoria para tests de dominio y de pantallas (sin SQLite nativo). */
export class MemoryInventoryStore implements InventoryStore {
  readonly products = new Map<string, Product>();
  readonly items = new Map<string, InventoryItem>();
  readonly movements = new Map<string, InventoryMovement>();

  clear(): void {
    this.products.clear();
    this.items.clear();
    this.movements.clear();
  }

  listProducts(householdId: string): Product[] {
    return [...this.products.values()]
      .filter((product) => product.householdId === householdId && product.deletedAt === null)
      .sort((left, right) => left.name.localeCompare(right.name));
  }

  getProduct(householdId: string, productId: string): Product | null {
    const product = this.products.get(productId);
    return product && product.householdId === householdId ? product : null;
  }

  listItems(householdId: string, location: Location): InventoryItem[] {
    return [...this.items.values()]
      .filter(
        (item) =>
          item.householdId === householdId && item.location === location && item.deletedAt === null,
      )
      .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  }

  getItem(householdId: string, itemId: string): InventoryItem | null {
    const item = this.items.get(itemId);
    return item && item.householdId === householdId ? item : null;
  }

  countActiveItems(householdId: string, productId: string): number {
    return [...this.items.values()].filter(
      (item) =>
        item.householdId === householdId && item.productId === productId && item.deletedAt === null,
    ).length;
  }

  countPendingChanges(householdId: string): number {
    const pendingProducts = [...this.products.values()].filter(
      (product) => product.householdId === householdId && product.syncStatus !== 'SYNCED',
    ).length;
    const pendingItems = [...this.items.values()].filter(
      (item) => item.householdId === householdId && item.syncStatus !== 'SYNCED',
    ).length;
    const pendingMovements = [...this.movements.values()].filter(
      (movement) => movement.householdId === householdId && movement.syncStatus !== 'SYNCED',
    ).length;
    return pendingProducts + pendingItems + pendingMovements;
  }

  saveProduct(product: Product): void {
    this.products.set(product.id, product);
  }

  saveItem(item: InventoryItem, movement: InventoryMovement | null): void {
    this.items.set(item.id, item);
    if (movement) {
      this.movements.set(movement.id, movement);
    }
  }

  saveProductAndItem(
    product: Product,
    item: InventoryItem,
    movement: InventoryMovement | null,
  ): void {
    this.products.set(product.id, product);
    this.saveItem(item, movement);
  }

  deleteItemHard(householdId: string, itemId: string): void {
    for (const movement of [...this.movements.values()]) {
      if (movement.householdId === householdId && movement.itemId === itemId) {
        this.movements.delete(movement.id);
      }
    }
    const item = this.items.get(itemId);
    if (item && item.householdId === householdId) {
      this.items.delete(itemId);
    }
  }

  deleteProductHard(householdId: string, productId: string): void {
    const product = this.products.get(productId);
    if (product && product.householdId === householdId) {
      this.products.delete(productId);
    }
  }
}

/** Contexto determinista: UUID secuenciales y un reloj que avanza 1 s por llamada. */
export function createTestContext(startIso = '2026-06-15T10:00:00.000Z'): InventoryContext {
  let idCounter = 0;
  let timeCounter = 0;
  const startMillis = Date.parse(startIso);
  return {
    newId: () => `00000000-0000-4000-8000-${String(++idCounter).padStart(12, '0')}`,
    now: () => new Date(startMillis + timeCounter++ * 1000).toISOString(),
  };
}
