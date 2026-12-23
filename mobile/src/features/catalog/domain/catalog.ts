/**
 * Modelo y utilidades puras del catálogo global de alimentos y sus reglas de
 * vida útil. No depende de React, Expo ni la base de datos.
 */

export const FOOD_GROUPS = [
  'FRUTA',
  'VERDURA',
  'PROTEINA',
  'CEREAL',
  'LEGUMBRE',
  'LACTEO',
  'GRASA',
  'PLATO_PREPARADO',
  'OTROS',
] as const;
export type FoodGroup = (typeof FOOD_GROUPS)[number];

export const FOOD_UNITS = ['UNIT', 'G', 'KG', 'ML', 'L'] as const;
export type FoodUnit = (typeof FOOD_UNITS)[number];

export const FOOD_LOCATIONS = ['PANTRY', 'FRIDGE', 'FREEZER'] as const;
export type FoodLocation = (typeof FOOD_LOCATIONS)[number];

export const SHELF_LIFE_STATES = ['SEALED', 'OPENED', 'THAWED'] as const;
export type ShelfLifeState = (typeof SHELF_LIFE_STATES)[number];

export interface FoodCatalogEntry {
  id: string;
  nameEs: string;
  nameEn: string;
  foodGroup: FoodGroup;
  defaultUnit: FoodUnit;
  createdAt: string;
  updatedAt: string;
}

export interface ShelfLifeRule {
  id: string;
  foodId: string | null;
  foodGroup: FoodGroup | null;
  location: FoodLocation | null;
  state: ShelfLifeState;
  days: number;
  notesEs: string | null;
  notesEn: string | null;
  createdAt: string;
  updatedAt: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isIsoInstant(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}

export function isFoodGroup(value: unknown): value is FoodGroup {
  return typeof value === 'string' && (FOOD_GROUPS as readonly string[]).includes(value);
}

function isFoodUnit(value: unknown): value is FoodUnit {
  return typeof value === 'string' && (FOOD_UNITS as readonly string[]).includes(value);
}

function isFoodLocation(value: unknown): value is FoodLocation {
  return typeof value === 'string' && (FOOD_LOCATIONS as readonly string[]).includes(value);
}

function isShelfLifeState(value: unknown): value is ShelfLifeState {
  return typeof value === 'string' && (SHELF_LIFE_STATES as readonly string[]).includes(value);
}

function parseFood(value: unknown): FoodCatalogEntry {
  if (!isRecord(value)) {
    throw new Error('Alimento del catálogo inválido');
  }
  const { id, nameEs, nameEn, foodGroup, defaultUnit, createdAt, updatedAt } = value;
  if (
    !isNonEmptyString(id) ||
    !isNonEmptyString(nameEs) ||
    !isNonEmptyString(nameEn) ||
    !isFoodGroup(foodGroup) ||
    !isFoodUnit(defaultUnit) ||
    !isIsoInstant(createdAt) ||
    !isIsoInstant(updatedAt)
  ) {
    throw new Error('Alimento del catálogo inválido');
  }
  return { id, nameEs, nameEn, foodGroup, defaultUnit, createdAt, updatedAt };
}

function parseRule(value: unknown): ShelfLifeRule {
  if (!isRecord(value)) {
    throw new Error('Regla de vida útil inválida');
  }
  const { id, foodId, foodGroup, location, state, days, notesEs, notesEn, createdAt, updatedAt } =
    value;
  const hasFood = isNonEmptyString(foodId);
  const hasGroup = isFoodGroup(foodGroup);
  const validScope = (hasFood && foodGroup === null) || (foodId === null && hasGroup);
  const validLocation = state === 'THAWED' ? location === null : isFoodLocation(location);
  if (
    !isNonEmptyString(id) ||
    !validScope ||
    !isShelfLifeState(state) ||
    !validLocation ||
    typeof days !== 'number' ||
    !Number.isInteger(days) ||
    days <= 0 ||
    !isNullableString(notesEs) ||
    !isNullableString(notesEn) ||
    !isIsoInstant(createdAt) ||
    !isIsoInstant(updatedAt)
  ) {
    throw new Error('Regla de vida útil inválida');
  }
  return {
    id,
    foodId: hasFood ? foodId : null,
    foodGroup: hasGroup ? foodGroup : null,
    location: isFoodLocation(location) ? location : null,
    state,
    days,
    notesEs,
    notesEn,
    createdAt,
    updatedAt,
  };
}

export function parseFoodCatalogResponse(value: unknown): FoodCatalogEntry[] {
  if (!Array.isArray(value)) {
    throw new Error('Respuesta de catálogo inválida');
  }
  return value.map(parseFood);
}

export function parseShelfLifeRulesResponse(value: unknown): ShelfLifeRule[] {
  if (!Array.isArray(value)) {
    throw new Error('Respuesta de reglas de vida útil inválida');
  }
  return value.map(parseRule);
}

/** Minúsculas, sin acentos y con espacios colapsados para búsquedas es/en. */
export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

/** Búsqueda local por nombre en español o inglés, sin distinguir mayúsculas ni acentos. */
export function searchFoodCatalog(
  foods: readonly FoodCatalogEntry[],
  query: string,
): FoodCatalogEntry[] {
  const needle = normalizeSearchText(query);
  if (!needle) {
    return [...foods];
  }
  return foods.filter(
    (food) =>
      normalizeSearchText(food.nameEs).includes(needle) ||
      normalizeSearchText(food.nameEn).includes(needle),
  );
}
