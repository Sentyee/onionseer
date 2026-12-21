export type HouseholdRole = 'ADMIN' | 'MEMBER';

export interface Household {
  id: string;
  name: string;
  currency: string;
  timezone: string;
  role: HouseholdRole;
  createdAt: string;
  updatedAt: string;
}

export interface PagedResponse<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Convierte la respuesta cruda de la API en un Household validado. */
export function parseHousehold(value: unknown): Household {
  if (!isRecord(value)) {
    throw new Error('Respuesta de hogar inválida');
  }
  const { id, name, currency, timezone, role, createdAt, updatedAt } = value;
  if (
    typeof id !== 'string' ||
    typeof name !== 'string' ||
    typeof currency !== 'string' ||
    typeof timezone !== 'string' ||
    (role !== 'ADMIN' && role !== 'MEMBER') ||
    typeof createdAt !== 'string' ||
    typeof updatedAt !== 'string'
  ) {
    throw new Error('Respuesta de hogar inválida');
  }
  return { id, name, currency, timezone, role, createdAt, updatedAt };
}

export function parsePagedHouseholds(value: unknown): PagedResponse<Household> {
  if (!isRecord(value) || !Array.isArray(value.content)) {
    throw new Error('Respuesta de hogares inválida');
  }
  const page = typeof value.page === 'number' ? value.page : 0;
  const size = typeof value.size === 'number' ? value.size : value.content.length;
  const totalElements =
    typeof value.totalElements === 'number' ? value.totalElements : value.content.length;
  const totalPages = typeof value.totalPages === 'number' ? value.totalPages : page + 1;
  return {
    content: value.content.map(parseHousehold),
    page,
    size,
    totalElements,
    totalPages,
  };
}

/** Devuelve la posición del hogar en la lista o -1. */
export function findHouseholdIndex(households: readonly Household[], id: string | null): number {
  if (!id) {
    return -1;
  }
  return households.findIndex((household) => household.id === id);
}
