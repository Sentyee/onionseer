import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppText } from '@/src/core/ui/AppText';
import { useAppTheme } from '@/src/core/ui/theme';
import { spacing } from '@/src/core/ui/tokens';
import { FOOD_GROUPS, type FoodGroup } from '@/src/features/catalog/domain/catalog';
import { foodGroupLabelKey } from '@/src/features/inventory/domain/labels';
import { SelectableChip } from '@/src/features/inventory/ui/SelectableChip';

export interface FoodGroupPickerProps {
  testIDPrefix: string;
  selected: FoodGroup | null;
  onSelect: (group: FoodGroup | null) => void;
  disabled?: boolean;
  /** Si hay alimento concreto, el grupo se deriva de él y no se elige a mano. */
  locked?: boolean;
}

/**
 * Selector opcional de grupo de alimentos. Sirve de respaldo para las reglas
 * de caducidad cuando el producto no tiene alimento concreto del catálogo
 * (p. ej. un producto mapeado desde Open Food Facts).
 */
export function FoodGroupPicker({
  testIDPrefix,
  selected,
  onSelect,
  disabled = false,
  locked = false,
}: FoodGroupPickerProps) {
  const { t } = useTranslation();
  const theme = useAppTheme();
  const chipsDisabled = disabled || locked;
  return (
    <View style={styles.section}>
      <AppText variant="sectionTitle">{t('inventory.foodGroup.label')}</AppText>
      {locked ? (
        <AppText
          variant="bodySecondary"
          color={theme.tokens.textMuted}
          testID={`${testIDPrefix}-food-group-locked`}
        >
          {t('inventory.foodGroup.derived')}
        </AppText>
      ) : null}
      <View style={styles.chips}>
        <SelectableChip
          testID={`${testIDPrefix}-food-group-none`}
          label={t('inventory.foodGroup.none')}
          selected={selected === null}
          onPress={() => onSelect(null)}
          disabled={chipsDisabled}
        />
        {FOOD_GROUPS.map((group) => (
          <SelectableChip
            key={group}
            testID={`${testIDPrefix}-food-group-${group}`}
            label={t(foodGroupLabelKey(group))}
            selected={selected === group}
            onPress={() => onSelect(group)}
            disabled={chipsDisabled}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
});
