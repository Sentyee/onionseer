import { isFoodGroup, type FoodGroup } from '@/src/features/catalog/domain/catalog';
import { parseQuantityToMilli } from './quantity';
import {
  isItemKind,
  isItemState,
  isUnit,
  type ItemDetailsInput,
  type ItemKind,
  type ItemState,
  type ProductInput,
  type Unit,
} from './types';

/** Errores de formulario por campo: valor = clave i18next traducible. */
export type FormErrors<K extends string> = Partial<Record<K, string>>;

export function hasFormErrors(errors: Record<string, string | undefined>): boolean {
  return Object.values(errors).some((value) => value !== undefined);
}

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
export const MIN_REASONABLE_DATE = '2000-01-01';
export const MAX_FUTURE_YEARS = 50;

/** Valida formato AAAA-MM-DD y que la fecha exista en el calendario. */
export function isValidIsoDate(value: string): boolean {
  const match = ISO_DATE_PATTERN.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function maxReasonableIsoDate(today: string = todayIsoDate()): string {
  const maxYear = Number(today.slice(0, 4)) + MAX_FUTURE_YEARS;
  return `${String(maxYear).padStart(4, '0')}${today.slice(4)}`;
}

/** Reglas de cordura del backend: entre 2000-01-01 y hoy + 50 años. */
export function isReasonableIsoDate(value: string, today: string = todayIsoDate()): boolean {
  return (
    isValidIsoDate(value) && value >= MIN_REASONABLE_DATE && value <= maxReasonableIsoDate(today)
  );
}

export function validateProductName(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed.length === 0) {
    return 'inventory.validation.productNameRequired';
  }
  if (trimmed.length > 120) {
    return 'inventory.validation.productNameLength';
  }
  return null;
}

export function validateBarcode(barcode: string): string | null {
  if (barcode.trim().length > 64) {
    return 'inventory.validation.barcodeLength';
  }
  return null;
}

export interface ProductFormValues {
  name: string;
  barcode: string;
  defaultUnit: Unit;
  catalogFoodId?: string | null;
  foodGroup?: FoodGroup | null;
  isPriority?: boolean;
  minQuantity?: string;
}

export type ProductFormField = 'name' | 'barcode' | 'defaultUnit' | 'foodGroup' | 'minQuantity';

export function validateProductForm(values: ProductFormValues): FormErrors<ProductFormField> {
  const errors: FormErrors<ProductFormField> = {};
  const nameError = validateProductName(values.name);
  if (nameError) {
    errors.name = nameError;
  }
  const barcodeError = validateBarcode(values.barcode);
  if (barcodeError) {
    errors.barcode = barcodeError;
  }
  if (!isUnit(values.defaultUnit)) {
    errors.defaultUnit = 'inventory.validation.unitInvalid';
  }
  if (
    values.foodGroup !== null &&
    values.foodGroup !== undefined &&
    !isFoodGroup(values.foodGroup)
  ) {
    errors.foodGroup = 'inventory.validation.foodGroupInvalid';
  }
  if (values.isPriority ?? false) {
    const minQuantity = (values.minQuantity ?? '').trim();
    if (minQuantity.length === 0) {
      errors.minQuantity = 'inventory.validation.minQuantityRequired';
    } else if (parseQuantityToMilli(minQuantity) === null) {
      errors.minQuantity = 'inventory.validation.minQuantityInvalid';
    }
  }
  return errors;
}

/** Normaliza los datos del formulario de producto al input de dominio. */
export function normalizeProductForm(values: ProductFormValues): ProductInput {
  const barcode = values.barcode.trim();
  const isPriority = values.isPriority ?? false;
  return {
    name: values.name.trim(),
    barcode: barcode.length === 0 ? null : barcode,
    defaultUnit: values.defaultUnit,
    catalogFoodId: emptyToNull(values.catalogFoodId ?? ''),
    foodGroup: values.foodGroup ?? null,
    isPriority,
    minQuantityMilli: isPriority ? parseQuantityToMilli((values.minQuantity ?? '').trim()) : null,
  };
}

/** Valida la cantidad de una acción de consumo o descarte frente a lo que queda en el lote. */
export function validateQuantityToUse(
  raw: string,
  availableMilli: number,
): { quantityMilli: number | null; error: string | null } {
  if (raw.trim().length === 0) {
    return { quantityMilli: null, error: 'inventory.validation.quantityRequired' };
  }
  const quantityMilli = parseQuantityToMilli(raw);
  if (quantityMilli === null) {
    return { quantityMilli: null, error: 'inventory.validation.quantityInvalid' };
  }
  if (quantityMilli > availableMilli) {
    return { quantityMilli: null, error: 'inventory.validation.quantityExceedsRemaining' };
  }
  return { quantityMilli, error: null };
}

/** Motivo obligatorio del descarte: no vacío y como máximo 255 caracteres. */
export function validateDiscardReason(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return 'inventory.validation.discardReasonRequired';
  }
  if (trimmed.length > 255) {
    return 'inventory.validation.discardReasonLength';
  }
  return null;
}

export interface ItemFormValues {
  kind: ItemKind;
  /** Producto existente elegido; null cuando se crea uno nuevo o es un plato. */
  productId: string | null;
  newProductName: string;
  newProductBarcode: string;
  /** Alimento del catálogo elegido/sugerido para el producto nuevo. */
  newProductCatalogFoodId?: string | null;
  /** Grupo de respaldo (p. ej. mapeado por Open Food Facts) si no hay alimento concreto. */
  newProductFoodGroup?: FoodGroup | null;
  quantity: string;
  unit: Unit;
  state: ItemState;
  purchasedOn: string;
  printedExpiry: string;
  expiresOn: string;
  recipeRef: string;
  portions: string;
}

export type ItemFormField =
  | 'kind'
  | 'product'
  | 'newProductName'
  | 'newProductBarcode'
  | 'newProductFoodGroup'
  | 'quantity'
  | 'unit'
  | 'state'
  | 'purchasedOn'
  | 'printedExpiry'
  | 'expiresOn'
  | 'recipeRef'
  | 'portions';

function validateOptionalDateField(
  raw: string,
  field: 'purchasedOn' | 'printedExpiry' | 'expiresOn',
  errors: FormErrors<ItemFormField>,
  today: string,
): string | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (!isReasonableIsoDate(trimmed, today)) {
    errors[field] = 'inventory.validation.dateInvalid';
    return null;
  }
  return trimmed;
}

export function validateItemForm(
  values: ItemFormValues,
  options?: { today?: string },
): FormErrors<ItemFormField> {
  const today = options?.today ?? todayIsoDate();
  const errors: FormErrors<ItemFormField> = {};

  if (!isItemKind(values.kind)) {
    errors.kind = 'inventory.validation.kindInvalid';
  }
  if (!isUnit(values.unit)) {
    errors.unit = 'inventory.validation.unitInvalid';
  }
  if (!isItemState(values.state)) {
    errors.state = 'inventory.validation.stateInvalid';
  }

  if (values.quantity.trim().length === 0) {
    errors.quantity = 'inventory.validation.quantityRequired';
  } else if (parseQuantityToMilli(values.quantity) === null) {
    errors.quantity = 'inventory.validation.quantityInvalid';
  }

  const purchasedOn = validateOptionalDateField(values.purchasedOn, 'purchasedOn', errors, today);
  validateOptionalDateField(values.printedExpiry, 'printedExpiry', errors, today);
  const expiresOn = validateOptionalDateField(values.expiresOn, 'expiresOn', errors, today);
  if (
    purchasedOn &&
    expiresOn &&
    expiresOn < purchasedOn &&
    !errors.purchasedOn &&
    !errors.expiresOn
  ) {
    errors.expiresOn = 'inventory.validation.expiresBeforePurchased';
  }

  const recipeRef = values.recipeRef.trim();
  const portions = values.portions.trim();
  const productId = values.productId?.trim() ?? '';
  const newProductName = values.newProductName.trim();

  if (values.kind === 'INGREDIENT') {
    if (productId.length === 0) {
      if (newProductName.length === 0) {
        errors.product = 'inventory.validation.productRequired';
      } else {
        const nameError = validateProductName(newProductName);
        if (nameError) {
          errors.newProductName = nameError;
        }
        const barcodeError = validateBarcode(values.newProductBarcode);
        if (barcodeError) {
          errors.newProductBarcode = barcodeError;
        }
        if (
          values.newProductFoodGroup !== null &&
          values.newProductFoodGroup !== undefined &&
          !isFoodGroup(values.newProductFoodGroup)
        ) {
          errors.newProductFoodGroup = 'inventory.validation.foodGroupInvalid';
        }
      }
    }
    if (recipeRef.length > 0) {
      errors.recipeRef = 'inventory.validation.recipeRefNotAllowed';
    }
    if (portions.length > 0) {
      errors.portions = 'inventory.validation.portionsNotAllowed';
    }
  } else if (values.kind === 'PREPARED_DISH') {
    if (productId.length > 0 || newProductName.length > 0) {
      errors.product = 'inventory.validation.productNotAllowed';
    }
    if (recipeRef.length > 255) {
      errors.recipeRef = 'inventory.validation.recipeRefLength';
    }
    if (portions.length > 0) {
      const parsed = Number(portions);
      if (!/^[1-9]\d*$/.test(portions) || !Number.isSafeInteger(parsed) || parsed > 2_147_483_647) {
        errors.portions = 'inventory.validation.portionsInvalid';
      }
    }
  }

  return errors;
}

function emptyToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

/**
 * Convierte un formulario ya validado en el input de dominio.
 * La caducidad manual siempre se guarda con fuente USER (si hay fecha).
 */
export function buildItemDetailsInput(
  values: ItemFormValues,
  options?: { expiryEdited?: boolean },
): ItemDetailsInput {
  const quantityMilli = parseQuantityToMilli(values.quantity);
  if (quantityMilli === null) {
    throw new Error('Cantidad no válida');
  }
  const trimmedProductId = emptyToNull(values.productId ?? '');
  const purchasedOn = emptyToNull(values.purchasedOn);
  const printedExpiry = emptyToNull(values.printedExpiry);
  const expiresOn = emptyToNull(values.expiresOn);

  if (values.kind === 'PREPARED_DISH') {
    const portionsText = emptyToNull(values.portions);
    return {
      kind: values.kind,
      productId: null,
      newProduct: null,
      quantityMilli,
      unit: values.unit,
      state: values.state,
      purchasedOn,
      printedExpiry,
      expiresOn,
      expiryEdited: options?.expiryEdited ?? true,
      recipeRef: emptyToNull(values.recipeRef),
      portions: portionsText === null ? null : Number(portionsText),
    };
  }

  const newProductName = emptyToNull(values.newProductName);
  return {
    kind: values.kind,
    productId: trimmedProductId,
    newProduct:
      trimmedProductId !== null
        ? null
        : {
            name: newProductName ?? '',
            barcode: emptyToNull(values.newProductBarcode),
            defaultUnit: values.unit,
            catalogFoodId: emptyToNull(values.newProductCatalogFoodId ?? ''),
            foodGroup: values.newProductFoodGroup ?? null,
            isPriority: false,
            minQuantityMilli: null,
          },
    quantityMilli,
    unit: values.unit,
    state: values.state,
    purchasedOn,
    printedExpiry,
    expiresOn,
    expiryEdited: options?.expiryEdited ?? true,
    recipeRef: null,
    portions: null,
  };
}
