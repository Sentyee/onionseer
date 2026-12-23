import { MAX_QUANTITY_MILLI } from '@/src/features/inventory/domain/quantity';
import {
  isLocation,
  isUnit,
  type Location,
  type Unit,
} from '@/src/features/inventory/domain/types';

export const SHOPPING_NAME_MAX_LENGTH = 120;

export function validateShoppingName(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return 'shopping.validation.nameRequired';
  }
  if (trimmed.length > SHOPPING_NAME_MAX_LENGTH) {
    return 'shopping.validation.nameLength';
  }
  return null;
}

export function validateShoppingQuantityMilli(quantityMilli: number): string | null {
  if (!Number.isSafeInteger(quantityMilli) || quantityMilli <= 0) {
    return 'shopping.validation.quantityInvalid';
  }
  if (quantityMilli > MAX_QUANTITY_MILLI) {
    return 'shopping.validation.quantityInvalid';
  }
  return null;
}

export function validateShoppingUnit(unit: unknown): unit is Unit {
  return isUnit(unit);
}

export function validateShoppingLocation(location: unknown): location is Location {
  return isLocation(location);
}
