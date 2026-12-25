import { MAX_QUANTITY_MILLI } from '@/src/features/inventory/domain/quantity';
import type { Unit } from '@/src/features/inventory/domain/types';

/**
 * Convierte una cantidad en milésimas entre unidades exactas permitidas:
 * misma unidad, G↔KG y ML↔L. Devuelve null si no es convertible sin perder
 * precisión o si excede el límite del backend (9 enteros y 3 decimales).
 */
export function convertQuantityToUnit(quantityMilli: number, from: Unit, to: Unit): number | null {
  if (!Number.isSafeInteger(quantityMilli) || quantityMilli <= 0) {
    return null;
  }
  if (from === to) {
    return quantityMilli <= MAX_QUANTITY_MILLI ? quantityMilli : null;
  }
  let result: number;
  if ((from === 'G' && to === 'KG') || (from === 'ML' && to === 'L')) {
    if (quantityMilli % 1000 !== 0) {
      return null;
    }
    result = quantityMilli / 1000;
  } else if ((from === 'KG' && to === 'G') || (from === 'L' && to === 'ML')) {
    result = quantityMilli * 1000;
  } else {
    return null;
  }
  if (!Number.isSafeInteger(result) || result <= 0 || result > MAX_QUANTITY_MILLI) {
    return null;
  }
  return result;
}

/** Unidades de producto compatibles con la unidad de la línea del ticket. */
export function isUnitCompatible(from: Unit, to: Unit): boolean {
  return (
    from === to ||
    ((from === 'G' || from === 'KG') && (to === 'G' || to === 'KG')) ||
    ((from === 'ML' || from === 'L') && (to === 'ML' || to === 'L'))
  );
}
