import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useAppTheme } from '@/src/core/ui/theme';
import { radii, spacing } from '@/src/core/ui/tokens';

export interface AppCardProps {
  children: ReactNode;
  padded?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/** Tarjeta base: superficie plana con radio 16 y padding de 16 por defecto. */
export function AppCard({ children, padded = true, testID, style }: AppCardProps) {
  const theme = useAppTheme();
  return (
    <View
      testID={testID}
      style={[
        styles.card,
        {
          backgroundColor: theme.tokens.surface,
          padding: padded ? spacing.md : 0,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radii.card,
    gap: spacing.sm,
  },
});
