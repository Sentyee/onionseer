import { Pressable, StyleSheet } from 'react-native';
import { Text, useTheme } from 'react-native-paper';

interface SelectableChipProps {
  testID?: string;
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
}

/** Chip seleccionable sencillo (sin dependencias de navegación) y accesible. */
export function SelectableChip({
  testID,
  label,
  selected,
  onPress,
  disabled = false,
}: SelectableChipProps) {
  const theme = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.chip,
        {
          borderColor: selected ? theme.colors.primary : theme.colors.outline,
          backgroundColor: selected ? theme.colors.primaryContainer : 'transparent',
        },
        disabled ? styles.disabled : null,
      ]}
    >
      <Text
        variant="labelLarge"
        style={{ color: selected ? theme.colors.onPrimaryContainer : theme.colors.onSurface }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  disabled: { opacity: 0.5 },
});
