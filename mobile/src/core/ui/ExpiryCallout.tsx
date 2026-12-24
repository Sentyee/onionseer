import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { AppText } from '@/src/core/ui/AppText';
import { useAppTheme } from '@/src/core/ui/theme';
import { radii } from '@/src/core/ui/tokens';

export type ExpiryCalloutTone = 'success' | 'warning' | 'danger';

export interface ExpiryCalloutProps {
  heading: string;
  dateLabel: string;
  helper?: string;
  tone?: ExpiryCalloutTone;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/** Tarjeta destacada de caducidad estimada; el tono sigue el estado de caducidad. */
export function ExpiryCallout({
  heading,
  dateLabel,
  helper,
  tone = 'success',
  testID,
  style,
}: ExpiryCalloutProps) {
  const theme = useAppTheme();

  let backgroundColor: string;
  let color: string;
  switch (tone) {
    case 'warning':
      backgroundColor = theme.tokens.warningSoft;
      color = theme.tokens.onWarningSoft;
      break;
    case 'danger':
      backgroundColor = theme.tokens.dangerContainer;
      color = theme.tokens.onDangerContainer;
      break;
    case 'success':
    default:
      backgroundColor = theme.tokens.successSoft;
      color = theme.tokens.onSuccessSoft;
      break;
  }

  return (
    <View testID={testID} style={[styles.callout, { backgroundColor }, style]}>
      <AppText variant="calloutLabel" color={color}>
        {heading}
      </AppText>
      <AppText variant="dataLarge" color={color} style={styles.date}>
        {dateLabel}
      </AppText>
      {helper ? (
        <AppText variant="subtitle" color={color} style={styles.helper}>
          {helper}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  callout: {
    borderRadius: radii.callout,
    padding: 18,
    gap: 2,
  },
  date: { marginTop: 2 },
  helper: { marginTop: 2 },
});
