import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { AppText } from '@/src/core/ui/AppText';
import { useAppTheme } from '@/src/core/ui/theme';
import { layout, radii } from '@/src/core/ui/tokens';

export interface ListRowProps {
  title: string;
  subtitle?: string;
  details?: ReactNode;
  left?: ReactNode;
  right?: ReactNode;
  onPress?: () => void;
  testID?: string;
  titleTestID?: string;
  subtitleTestID?: string;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

/** Fila de tarjeta/tarjeta-lista: título y detalle a la izquierda, accesorio a la derecha. */
export function ListRow({
  title,
  subtitle,
  details,
  left,
  right,
  onPress,
  testID,
  titleTestID,
  subtitleTestID,
  accessibilityLabel,
  style,
}: ListRowProps) {
  const theme = useAppTheme();
  const content = (
    <>
      {left}
      <View style={styles.textBlock}>
        <AppText variant="itemTitle" testID={titleTestID}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText
            variant="bodySecondary"
            color={theme.tokens.textMuted}
            style={styles.subtitle}
            testID={subtitleTestID}
          >
            {subtitle}
          </AppText>
        ) : null}
        {details}
      </View>
      {right ? <View style={styles.right}>{right}</View> : null}
    </>
  );

  const rowStyle = [styles.row, { backgroundColor: theme.tokens.surface }, style];

  if (!onPress) {
    return (
      <View
        testID={testID}
        accessible={accessibilityLabel !== undefined}
        accessibilityLabel={accessibilityLabel}
        style={rowStyle}
      >
        {content}
      </View>
    );
  }

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      android_ripple={{ color: theme.tokens.ripple }}
      style={({ pressed }) => [rowStyle, pressed ? styles.pressed : null]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: layout.rowPaddingVertical,
    paddingHorizontal: layout.rowPaddingHorizontal,
    borderRadius: radii.card,
    minHeight: layout.touchTarget,
    flexWrap: 'wrap',
  },
  textBlock: { flex: 1, gap: 2 },
  subtitle: { marginTop: 0 },
  right: { alignItems: 'flex-end', justifyContent: 'center' },
  pressed: { opacity: 0.9 },
});
