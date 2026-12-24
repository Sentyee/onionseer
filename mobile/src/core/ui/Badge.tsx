import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { AppText } from '@/src/core/ui/AppText';
import { useAppTheme } from '@/src/core/ui/theme';
import { radii } from '@/src/core/ui/tokens';

export type BadgeTone = 'neutral' | 'success' | 'warning' | 'danger';

export interface BadgeProps {
  label: string;
  tone?: BadgeTone;
  testID?: string;
  /** testID del texto interno (útil cuando se consulta el contenido literal). */
  labelTestID?: string;
  style?: StyleProp<ViewStyle>;
}

/** Pastilla de estado: siempre lleva texto además del color. */
export function Badge({ label, tone = 'neutral', testID, labelTestID, style }: BadgeProps) {
  const theme = useAppTheme();

  let backgroundColor: string;
  let color: string;
  switch (tone) {
    case 'success':
      backgroundColor = theme.tokens.successSoft;
      color = theme.tokens.onSuccessSoft;
      break;
    case 'warning':
      backgroundColor = theme.tokens.warningSoft;
      color = theme.tokens.onWarningSoft;
      break;
    case 'danger':
      backgroundColor = theme.tokens.dangerContainer;
      color = theme.tokens.onDangerContainer;
      break;
    case 'neutral':
    default:
      backgroundColor = theme.tokens.primarySoft;
      color = theme.tokens.onPrimarySoft;
      break;
  }

  return (
    <View testID={testID} style={[styles.badge, { backgroundColor }, style]}>
      <AppText variant="badge" color={color} testID={labelTestID}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    borderRadius: radii.badge,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
});
