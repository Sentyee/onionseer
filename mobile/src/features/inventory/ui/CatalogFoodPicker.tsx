import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/src/core/ui/AppText';
import { FormField } from '@/src/core/ui/FormField';
import { PillButton } from '@/src/core/ui/PillButton';
import { NoticeBanner } from '@/src/core/ui/StateViews';
import { useAppTheme } from '@/src/core/ui/theme';
import { spacing } from '@/src/core/ui/tokens';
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
  const theme = useAppTheme();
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
      <AppText variant="sectionTitle">{t('inventory.catalog.label')}</AppText>
      {selectedFood ? (
        <View style={styles.selectedRow}>
          <AppText
            testID={`${testIDPrefix}-catalog-selected`}
            variant="bodySecondary"
            color={theme.tokens.text}
          >
            {foodName(selectedFood)} ·{' '}
            {t(mode === 'auto' ? 'inventory.catalog.suggested' : 'inventory.catalog.manual')}
          </AppText>
          <PillButton
            testID={`${testIDPrefix}-catalog-clear`}
            variant="text"
            compact
            onPress={onClear}
            disabled={disabled}
          >
            {t('inventory.catalog.clear')}
          </PillButton>
        </View>
      ) : (
        <AppText
          testID={`${testIDPrefix}-catalog-selected`}
          variant="bodySecondary"
          color={theme.tokens.textMuted}
        >
          {t('inventory.catalog.noCatalog')}
        </AppText>
      )}
      {catalogEmpty ? (
        <NoticeBanner
          tone="info"
          testID={`${testIDPrefix}-catalog-empty`}
          message={t('inventory.catalog.empty')}
        />
      ) : (
        <>
          <FormField
            testID={`${testIDPrefix}-catalog-search`}
            label={t('inventory.catalog.searchPlaceholder')}
            value={query}
            onChangeText={setQuery}
            autoCapitalize="none"
            autoCorrect={false}
            disabled={disabled}
          />
          {trimmedQuery.length > 0 && results.length === 0 ? (
            <NoticeBanner
              tone="info"
              testID={`${testIDPrefix}-catalog-no-matches`}
              message={t('inventory.catalog.noMatches')}
            />
          ) : null}
          {results.length > 0 ? (
            <View style={styles.results}>
              {results.map((food) => (
                <PillButton
                  key={food.id}
                  testID={`${testIDPrefix}-catalog-option-${food.id}`}
                  variant="outline"
                  compact
                  disabled={disabled}
                  onPress={() => {
                    onSelect(food);
                    setQuery('');
                  }}
                >
                  {foodName(food)}
                </PillButton>
              ))}
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.xs },
  selectedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.xxs,
  },
  results: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: spacing.xs },
});
