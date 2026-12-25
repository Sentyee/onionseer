import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/src/core/ui/AppText';
import { useAppTheme } from '@/src/core/ui/theme';
import { layout, radii, spacing } from '@/src/core/ui/tokens';

export interface BottomNavItem {
  key: string;
  label: string;
  active: boolean;
  onPress: () => void;
  testID?: string;
  disabled?: boolean;
}

export interface BottomNavProps {
  items: BottomNavItem[];
  testID?: string;
}

/** Navegación inferior presentacional: pestaña activa en naranja suave. */
export function BottomNav({ items, testID }: BottomNavProps) {
  const insets = useSafeAreaInsets();
  const theme = useAppTheme();

  return (
    <View
      testID={testID}
      accessibilityRole="tablist"
      style={[
        styles.nav,
        {
          backgroundColor: theme.tokens.surface,
          paddingBottom: spacing.sm + insets.bottom,
        },
      ]}
    >
      {items.map((item) => (
        <Pressable
          key={item.key}
          testID={item.testID}
          accessibilityRole="tab"
          accessibilityState={{
            selected: item.active,
            disabled: item.disabled ?? false,
          }}
          accessibilityLabel={item.label}
          onPress={item.onPress}
          disabled={item.disabled}
          android_ripple={{ color: theme.tokens.ripple }}
          style={({ pressed }) => [
            styles.item,
            item.active ? { backgroundColor: theme.tokens.accentSoft } : null,
            item.disabled ? styles.disabled : null,
            pressed && !item.disabled ? styles.pressed : null,
          ]}
        >
          <AppText
            variant="nav"
            color={theme.tokens.text}
            style={styles.label}
            maxFontSizeMultiplier={1.2}
          >
            {item.label}
          </AppText>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  nav: {
    flexDirection: 'row',
    alignItems: 'stretch',
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  item: {
    flex: 1,
    minHeight: layout.touchTarget,
    borderRadius: radii.button,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  label: { textAlign: 'center' },
  disabled: { opacity: 0.38 },
  pressed: { opacity: 0.85 },
});
