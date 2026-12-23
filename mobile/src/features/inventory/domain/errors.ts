export type InventoryErrorCode =
  | 'validation'
  | 'product_not_found'
  | 'item_not_found'
  | 'product_has_active_items'
  | 'same_location'
  | 'insufficient_quantity'
  | 'invalid_state_transition';

const DEFAULT_KEYS: Record<InventoryErrorCode, string> = {
  validation: 'inventory.errors.validation',
  product_not_found: 'inventory.errors.productNotFound',
  item_not_found: 'inventory.errors.itemNotFound',
  product_has_active_items: 'inventory.errors.productHasActiveItems',
  same_location: 'inventory.errors.sameLocation',
  insufficient_quantity: 'inventory.errors.insufficientQuantity',
  invalid_state_transition: 'inventory.errors.invalidStateTransition',
};

/** Error de dominio con un código estable y una clave i18next traducible. */
export class InventoryError extends Error {
  readonly code: InventoryErrorCode;
  readonly key: string;

  constructor(code: InventoryErrorCode, key: string = DEFAULT_KEYS[code]) {
    super(key);
    this.name = 'InventoryError';
    this.code = code;
    this.key = key;
  }
}

/** Clave i18next para mostrar un error de inventario en la UI. */
export function inventoryErrorKey(error: unknown): string {
  if (error instanceof InventoryError) {
    return error.key;
  }
  return 'errors.unknown';
}
