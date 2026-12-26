import type { StatsLocalSnapshot } from './types';

/**
 * Contrato de lectura local de estadísticas (SQLite en la app). Solo devuelve
 * datos del hogar activo: movimientos CONSUME/DISCARD, lotes y productos
 * (incluidos los borrados lógicamente), catálogo y tickets CONFIRMED con sus
 * líneas y tiendas. Nunca escribe ni consulta la red.
 */
export interface StatsLocalRepository {
  loadSnapshot(householdId: string): StatsLocalSnapshot;
}
