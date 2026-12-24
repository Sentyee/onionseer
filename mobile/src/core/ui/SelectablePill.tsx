import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { AppText } from '@/src/core/ui/AppText';
import { useAppTheme } from '@/src/core/ui/theme';
import { layout, radii } from '@/src/core/ui/tokens';

export interface SelectablePillProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Chip/pestaña seleccionable en píldora: activo en verde sólido, inactivo en
 * verde suave. Cumple 48 dp de área táctil y anuncia su estado a accesibilidad.
 */
export function SelectablePill({
  label,
  selected,
  onPress,
  disabled = false,
  testID,
  style,
}: SelectablePillProps) {
  const theme = useAppTheme();
  const backgroundColor = selected ? theme.tokens.primary : theme.tokens.primarySoft;
  const textColor = selected ? theme.tokens.onPrimary : theme.tokens.onPrimarySoft;

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      android_ripple={{ color: theme.tokens.ripple }}
      style={({ pressed }) => [
        styles.pill,
        { backgroundColor },
        disabled ? styles.disabled : null,
        pressed && !disabled ? styles.pressed : null,
        style,
      ]}
    >
      <AppText variant="button" color={textColor} style={styles.label}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    minHeight: layout.touchTarget,
    borderRadius: radii.button,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { textAlign: 'center' },
  disabled: { opacity: 0.38 },
  pressed: { opacity: 0.85 },
});
