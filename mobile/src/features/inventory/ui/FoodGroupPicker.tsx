import { StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';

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
  const chipsDisabled = disabled || locked;
  return (
    <View style={styles.section}>
      <Text variant="titleSmall">{t('inventory.foodGroup.label')}</Text>
      {locked ? (
        <Text variant="bodySmall" style={styles.muted} testID={`${testIDPrefix}-food-group-locked`}>
          {t('inventory.foodGroup.derived')}
        </Text>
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
  section: { gap: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  muted: { opacity: 0.75 },
});
