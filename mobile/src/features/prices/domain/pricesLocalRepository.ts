import type { PricesLocalSnapshot } from './types';

/**
 * Contrato de lectura local de precios (SQLite en la app). Solo devuelve datos
 * del hogar activo: tickets CONFIRMED, sus líneas, tiendas, productos
 * (incluidos los borrados lógicamente) y catálogo cacheado. Nunca escribe.
 */
export interface PricesLocalRepository {
  loadSnapshot(householdId: string): PricesLocalSnapshot;
}
