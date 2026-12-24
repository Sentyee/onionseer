import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/src/core/ui/AppText';
import { useAppTheme } from '@/src/core/ui/theme';
import { radii, spacing } from '@/src/core/ui/tokens';

export interface HeroHeaderProps {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children?: ReactNode;
  testID?: string;
  titleTestID?: string;
  subtitleTestID?: string;
}

/** Cabecera verde a sangre con esquinas inferiores redondeadas. */
export function HeroHeader({
  title,
  subtitle,
  actions,
  children,
  testID,
  titleTestID,
  subtitleTestID,
}: HeroHeaderProps) {
  const insets = useSafeAreaInsets();
  const theme = useAppTheme();

  return (
    <View
      testID={testID}
      style={[
        styles.header,
        {
          paddingTop: insets.top + spacing.md,
          paddingLeft: spacing.lg + insets.left,
          paddingRight: spacing.lg + insets.right,
          backgroundColor: theme.tokens.primary,
        },
      ]}
    >
      <View style={styles.row}>
        <View style={styles.titleBlock}>
          <AppText variant="screenTitle" color={theme.tokens.onPrimary} testID={titleTestID}>
            {title}
          </AppText>
          {subtitle ? (
            <AppText
              variant="subtitle"
              color={theme.tokens.headerSubtitle}
              style={styles.subtitle}
              testID={subtitleTestID}
            >
              {subtitle}
            </AppText>
          ) : null}
        </View>
        {actions ? <View style={styles.actions}>{actions}</View> : null}
      </View>
      {children ? <View style={styles.extra}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingBottom: 22,
    borderBottomLeftRadius: radii.header,
    borderBottomRightRadius: radii.header,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.xs,
  },
  titleBlock: { flex: 1, gap: spacing.xxs },
  subtitle: { marginTop: 0 },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxs,
  },
  extra: { marginTop: spacing.sm, gap: spacing.xs },
});
