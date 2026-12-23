export type ShoppingErrorCode =
  | 'validation'
  | 'shopping_item_not_found'
  | 'shopping_item_duplicate'
  | 'shopping_item_immutable'
  | 'product_not_found';

const DEFAULT_KEYS: Record<ShoppingErrorCode, string> = {
  validation: 'shopping.errors.validation',
  shopping_item_not_found: 'shopping.errors.itemNotFound',
  shopping_item_duplicate: 'shopping.errors.duplicate',
  shopping_item_immutable: 'shopping.errors.immutable',
  product_not_found: 'inventory.errors.productNotFound',
};

/** Error de dominio de la lista de la compra con clave i18next traducible. */
export class ShoppingError extends Error {
  readonly code: ShoppingErrorCode;
  readonly key: string;

  constructor(code: ShoppingErrorCode, key: string = DEFAULT_KEYS[code]) {
    super(key);
    this.name = 'ShoppingError';
    this.code = code;
    this.key = key;
  }
}

export function shoppingErrorKey(error: unknown): string {
  if (error instanceof ShoppingError) {
    return error.key;
  }
  if (error instanceof Error && 'key' in error && typeof error.key === 'string') {
    return error.key;
  }
  return 'errors.unknown';
}
