import type { FoodCatalogEntry } from '@/src/features/catalog/domain/catalog';
import { suggestFoodForProductName } from '@/src/features/catalog/domain/foodSuggestion';

const T1 = '2026-01-01T00:00:00.000Z';

function food(id: string, nameEs: string, nameEn: string): FoodCatalogEntry {
  return {
    id,
    nameEs,
    nameEn,
    foodGroup: 'OTROS',
    defaultUnit: 'UNIT',
    createdAt: T1,
    updatedAt: T1,
  };
}

const FOODS = [
  food('leche', 'Leche', 'Milk'),
  food('leche-entera', 'Leche entera', 'Whole milk'),
  food('calabaza', 'Calabaza', 'Pumpkin'),
  food('arroz', 'Arroz', 'Rice'),
  food('arandano', 'Arándano', 'Blueberry'),
];

describe('sugerencia de alimento del catálogo al escribir el nombre', () => {
  it('sugiere Leche para "Leche Pascual desnatada" y Calabaza para "Calabaza de mi huerto"', () => {
    expect(suggestFoodForProductName(FOODS, 'Leche Pascual desnatada')?.id).toBe('leche');
    expect(suggestFoodForProductName(FOODS, 'Calabaza de mi huerto')?.id).toBe('calabaza');
  });

  it('normaliza mayúsculas y acentos y prefiere la coincidencia más específica', () => {
    expect(suggestFoodForProductName(FOODS, 'LECHE')?.id).toBe('leche');
    expect(suggestFoodForProductName(FOODS, 'leche entera Pascual')?.id).toBe('leche-entera');
    expect(suggestFoodForProductName(FOODS, 'ARANDANO congelado')?.id).toBe('arandano');
    expect(suggestFoodForProductName(FOODS, 'Pumpkin soup')?.id).toBe('calabaza');
  });

  it('no inventa si no hay coincidencia, si hay empate o si el nombre está vacío', () => {
    expect(suggestFoodForProductName(FOODS, 'Producto raro sin catálogo')).toBeNull();
    expect(suggestFoodForProductName(FOODS, 'Arroz con leche')).toBeNull();
    expect(suggestFoodForProductName(FOODS, '   ')).toBeNull();
    expect(suggestFoodForProductName([], 'Leche')).toBeNull();
  });
});
