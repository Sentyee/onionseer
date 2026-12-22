import { normalizeSearchText, type FoodCatalogEntry } from './catalog';

function tokenize(value: string): string[] {
  return normalizeSearchText(value)
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 0);
}

/**
 * Sugiere el alimento del catálogo más probable para un nombre de producto
 * escrito por el usuario, sin red.
 *
 * Heurístico simple y explícito: todos los tokens de `name_es` o `name_en` del
 * alimento deben aparecer como tokens del nombre del producto. Gana la
 * coincidencia más específica (más tokens y nombre más largo); si hay empate
 * entre alimentos distintos no se sugiere nada. La UI siempre permite cambiarlo
 * o quitarlo.
 */
export function suggestFoodForProductName(
  foods: readonly FoodCatalogEntry[],
  productName: string,
): FoodCatalogEntry | null {
  const queryTokens = new Set(tokenize(productName));
  if (queryTokens.size === 0) {
    return null;
  }

  interface Candidate {
    food: FoodCatalogEntry;
    tokenCount: number;
    nameLength: number;
  }
  const candidates: Candidate[] = [];

  for (const food of foods) {
    let bestTokenCount = 0;
    let bestNameLength = 0;
    for (const name of [food.nameEs, food.nameEn]) {
      const nameTokens = tokenize(name);
      if (nameTokens.length === 0) {
        continue;
      }
      const matchesAll = nameTokens.every((token) => queryTokens.has(token));
      if (!matchesAll) {
        continue;
      }
      const normalizedLength = normalizeSearchText(name).length;
      if (
        nameTokens.length > bestTokenCount ||
        (nameTokens.length === bestTokenCount && normalizedLength > bestNameLength)
      ) {
        bestTokenCount = nameTokens.length;
        bestNameLength = normalizedLength;
      }
    }
    if (bestTokenCount > 0) {
      candidates.push({
        food,
        tokenCount: bestTokenCount,
        nameLength: bestNameLength,
      });
    }
  }

  if (candidates.length === 0) {
    return null;
  }
  candidates.sort(
    (left, right) =>
      right.tokenCount - left.tokenCount ||
      right.nameLength - left.nameLength ||
      left.food.id.localeCompare(right.food.id),
  );
  const top = candidates[0];
  const tied = candidates.filter(
    (candidate) =>
      candidate.tokenCount === top.tokenCount && candidate.nameLength === top.nameLength,
  );
  if (tied.length !== 1) {
    return null;
  }
  return top.food;
}
