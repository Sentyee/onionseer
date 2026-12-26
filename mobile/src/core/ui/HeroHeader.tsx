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
  /** Coloca las acciones en una fila propia bajo el título y el contenido extra. */
  actionsBelow?: boolean;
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
  actionsBelow = false,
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
        {actions && !actionsBelow ? <View style={styles.actions}>{actions}</View> : null}
      </View>
      {children ? <View style={styles.extra}>{children}</View> : null}
      {actions && actionsBelow ? (
        <View testID="hero-actions-below" style={styles.actionsBelow}>
          {actions}
        </View>
      ) : null}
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
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    gap: spacing.xs,
  },
  titleBlock: { flexGrow: 1, flexShrink: 1, flexBasis: 200, gap: spacing.xxs },
  subtitle: { marginTop: 0 },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: spacing.xxs,
    marginLeft: 'auto',
  },
  extra: { marginTop: spacing.sm, gap: spacing.xs },
  actionsBelow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.xxs,
    marginTop: spacing.xs,
  },
});
