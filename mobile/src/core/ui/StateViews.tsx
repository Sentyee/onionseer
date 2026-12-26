import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { AppText } from '@/src/core/ui/AppText';
import { PillButton } from '@/src/core/ui/PillButton';
import { useAppTheme } from '@/src/core/ui/theme';
import { radii, spacing } from '@/src/core/ui/tokens';

export type NoticeTone = 'info' | 'warning' | 'success' | 'danger';

export interface NoticeBannerProps {
  message: string;
  tone?: NoticeTone;
  testID?: string;
  labelTestID?: string;
  style?: StyleProp<ViewStyle>;
}

/** Banda de aviso no bloqueante (offline, sync, información, error persistente). */
export function NoticeBanner({
  message,
  tone = 'info',
  testID,
  labelTestID,
  style,
}: NoticeBannerProps) {
  const theme = useAppTheme();

  let backgroundColor: string;
  let color: string;
  switch (tone) {
    case 'warning':
      backgroundColor = theme.tokens.warningSoft;
      color = theme.tokens.onWarningSoft;
      break;
    case 'success':
      backgroundColor = theme.tokens.successSoft;
      color = theme.tokens.onSuccessSoft;
      break;
    case 'danger':
      backgroundColor = theme.tokens.dangerContainer;
      color = theme.tokens.onDangerContainer;
      break;
    case 'info':
    default:
      backgroundColor = theme.tokens.primarySoft;
      color = theme.tokens.onPrimarySoft;
      break;
  }

  return (
    <View
      testID={testID}
      accessibilityRole={tone === 'danger' ? 'alert' : undefined}
      accessibilityLiveRegion={tone === 'danger' ? 'assertive' : 'polite'}
      style={[styles.notice, { backgroundColor }, style]}
    >
      <AppText variant="bodySecondary" color={color} testID={labelTestID}>
        {message}
      </AppText>
    </View>
  );
}

export interface EmptyStateProps {
  title: string;
  description?: string;
  action?: ReactNode;
  actionLabel?: string;
  onAction?: () => void;
  actionTestID?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/** Estado vacío con título, explicación y acción opcional. */
export function EmptyState({
  title,
  description,
  action,
  actionLabel,
  onAction,
  actionTestID,
  testID,
  style,
}: EmptyStateProps) {
  const theme = useAppTheme();
  return (
    <View testID={testID} style={[styles.empty, { backgroundColor: theme.tokens.surface }, style]}>
      <AppText variant="sectionTitle">{title}</AppText>
      {description ? (
        <AppText variant="subtitle" color={theme.tokens.textMuted}>
          {description}
        </AppText>
      ) : null}
      {action}
      {!action && actionLabel && onAction ? (
        <PillButton
          variant="primary"
          onPress={onAction}
          testID={actionTestID}
          style={styles.action}
        >
          {actionLabel}
        </PillButton>
      ) : null}
    </View>
  );
}

export interface LoadingStateProps {
  label?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/** Indicador de carga con texto opcional. */
export function LoadingState({ label, testID, style }: LoadingStateProps) {
  const theme = useAppTheme();
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      style={[styles.loading, style]}
    >
      <ActivityIndicator color={theme.tokens.primaryText} importantForAccessibility="no" />
      {label ? (
        <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
          {label}
        </AppText>
      ) : null}
    </View>
  );
}

export interface ErrorStateProps {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  testID?: string;
  messageTestID?: string;
  retryTestID?: string;
  style?: StyleProp<ViewStyle>;
}

/** Error persistente con reintento opcional; el color y el texto se muestran juntos. */
export function ErrorState({
  message,
  onRetry,
  retryLabel,
  testID,
  messageTestID,
  retryTestID,
  style,
}: ErrorStateProps) {
  const theme = useAppTheme();
  return (
    <View
      testID={testID}
      accessibilityRole="alert"
      accessibilityLiveRegion="assertive"
      style={[styles.error, { backgroundColor: theme.tokens.surface }, style]}
    >
      <AppText variant="bodySecondary" color={theme.tokens.dangerText} testID={messageTestID}>
        {message}
      </AppText>
      {onRetry && retryLabel ? (
        <PillButton variant="primary" onPress={onRetry} testID={retryTestID} style={styles.action}>
          {retryLabel}
        </PillButton>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    borderRadius: 12,
    paddingVertical: spacing.sm,
    paddingHorizontal: 14,
  },
  empty: {
    borderRadius: radii.card,
    padding: spacing.lg,
    gap: spacing.xs,
  },
  loading: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.xl,
  },
  error: {
    borderRadius: radii.card,
    padding: spacing.md,
    gap: spacing.sm,
  },
  action: { alignSelf: 'flex-start' },
});
