import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, HelperText, Text, TextInput } from 'react-native-paper';
import { useTranslation } from 'react-i18next';

import type { FoodCatalogEntry } from '@/src/features/catalog/domain/catalog';
import { getCatalogRepository } from '@/src/services';

export interface CatalogFoodPickerProps {
  testIDPrefix: string;
  selectedFoodId: string | null;
  /** `auto` = sugerencia recalculable al escribir; `manual` = elección del usuario fija. */
  mode: 'auto' | 'manual';
  onSelect: (food: FoodCatalogEntry) => void;
  onClear: () => void;
  disabled?: boolean;
}

const MAX_RESULTS = 8;

/**
 * Selector/autocompletado de alimento del catálogo cacheado en SQLite (offline).
 * Muestra si el vínculo fue sugerido automáticamente o elegido a mano y permite
 * quitarlo para guardar un producto personalizado.
 */
export function CatalogFoodPicker({
  testIDPrefix,
  selectedFoodId,
  mode,
  onSelect,
  onClear,
  disabled = false,
}: CatalogFoodPickerProps) {
  const { t, i18n } = useTranslation();
  const [query, setQuery] = useState('');
  const catalog = getCatalogRepository();
  const selectedFood = selectedFoodId ? catalog.getFood(selectedFoodId) : null;
  const catalogEmpty = catalog.listFoods().length === 0;
  const trimmedQuery = query.trim();
  const results =
    trimmedQuery.length > 0 ? catalog.searchFoods(trimmedQuery).slice(0, MAX_RESULTS) : [];

  const foodName = (food: FoodCatalogEntry): string =>
    i18n.language.startsWith('en') ? food.nameEn : food.nameEs;

  return (
    <View style={styles.section}>
      <Text variant="titleSmall">{t('inventory.catalog.label')}</Text>
      {selectedFood ? (
        <View style={styles.selectedRow}>
          <Text testID={`${testIDPrefix}-catalog-selected`} variant="bodyMedium">
            {foodName(selectedFood)} ·{' '}
            {t(mode === 'auto' ? 'inventory.catalog.suggested' : 'inventory.catalog.manual')}
          </Text>
          <Button
            testID={`${testIDPrefix}-catalog-clear`}
            compact
            mode="text"
            onPress={onClear}
            disabled={disabled}
          >
            {t('inventory.catalog.clear')}
          </Button>
        </View>
      ) : (
        <Text testID={`${testIDPrefix}-catalog-selected`} variant="bodySmall" style={styles.muted}>
          {t('inventory.catalog.noCatalog')}
        </Text>
      )}
      {catalogEmpty ? (
        <HelperText type="info" visible testID={`${testIDPrefix}-catalog-empty`}>
          {t('inventory.catalog.empty')}
        </HelperText>
      ) : (
        <>
          <TextInput
            testID={`${testIDPrefix}-catalog-search`}
            mode="outlined"
            dense
            label={t('inventory.catalog.searchPlaceholder')}
            value={query}
            onChangeText={setQuery}
            autoCapitalize="none"
            autoCorrect={false}
            disabled={disabled}
          />
          {trimmedQuery.length > 0 && results.length === 0 ? (
            <HelperText type="info" visible testID={`${testIDPrefix}-catalog-no-matches`}>
              {t('inventory.catalog.noMatches')}
            </HelperText>
          ) : null}
          {results.length > 0 ? (
            <View style={styles.results}>
              {results.map((food) => (
                <Button
                  key={food.id}
                  testID={`${testIDPrefix}-catalog-option-${food.id}`}
                  compact
                  mode="outlined"
                  disabled={disabled}
                  onPress={() => {
                    onSelect(food);
                    setQuery('');
                  }}
                >
                  {foodName(food)}
                </Button>
              ))}
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 6 },
  selectedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 4,
  },
  muted: { opacity: 0.75 },
  results: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
