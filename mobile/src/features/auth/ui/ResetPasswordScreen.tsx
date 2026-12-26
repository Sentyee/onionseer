import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { IconButton } from 'react-native-paper';
import { useTranslation } from 'react-i18next';

import { apiErrorKey } from '@/src/core/network/apiError';
import { useIsOnline } from '@/src/core/network/useIsOnline';
import { AppCard } from '@/src/core/ui/AppCard';
import { AppScreen } from '@/src/core/ui/AppScreen';
import { AppText } from '@/src/core/ui/AppText';
import { FormField } from '@/src/core/ui/FormField';
import { HeroHeader } from '@/src/core/ui/HeroHeader';
import { PillButton } from '@/src/core/ui/PillButton';
import { EmptyState, NoticeBanner } from '@/src/core/ui/StateViews';
import { useAppTheme } from '@/src/core/ui/theme';
import { spacing } from '@/src/core/ui/tokens';
import { useSessionStore } from '@/src/features/auth/data/sessionStore';
import {
  hasErrors,
  validateResetPasswordForm,
  type FieldErrorKeys,
} from '@/src/features/auth/domain/validation';
import { getAuthApi } from '@/src/services';

export default function ResetPasswordScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const theme = useAppTheme();
  const isOnline = useIsOnline();
  const expireSession = useSessionStore((state) => state.expireSession);
  const params = useLocalSearchParams<{ token?: string | string[] }>();
  const rawToken = Array.isArray(params.token) ? params.token[0] : params.token;
  const token = (rawToken ?? '').trim();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrorKeys<'password' | 'confirmPassword'>>(
    {},
  );
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const goToLogin = () => router.replace('/login');

  const onSubmit = async () => {
    const errors = validateResetPasswordForm({ password, confirmPassword });
    setFieldErrors(errors);
    if (hasErrors(errors)) {
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      await getAuthApi().resetPassword(token, password);
      setDone(true);
      try {
        // El backend revoca todas las sesiones al restablecer la contraseña.
        await expireSession();
      } catch {
        // La pantalla de éxito sigue disponible aunque la limpieza local falle.
      }
    } catch (error) {
      setSubmitError(apiErrorKey(error));
    } finally {
      setSubmitting(false);
    }
  };

  const header = (
    <HeroHeader
      title={t('auth.resetTitle')}
      subtitle={t('auth.resetSubtitle')}
      actions={
        <IconButton
          testID="reset-password-back"
          icon="arrow-left"
          iconColor={theme.tokens.onPrimary}
          accessibilityLabel={t('auth.back')}
          onPress={goToLogin}
        />
      }
    />
  );

  if (token.length === 0) {
    return (
      <AppScreen testID="reset-password-scroll" header={header}>
        <EmptyState
          testID="reset-password-invalid-link"
          title={t('auth.resetInvalidLinkTitle')}
          description={t('auth.resetInvalidLinkBody')}
          actionLabel={t('auth.resetRequestNewLink')}
          onAction={() => router.replace('/forgot-password')}
          actionTestID="reset-password-request-new"
        />
        <PillButton testID="reset-password-go-to-login" variant="text" onPress={goToLogin}>
          {t('auth.backToLogin')}
        </PillButton>
      </AppScreen>
    );
  }

  if (done) {
    return (
      <AppScreen testID="reset-password-scroll" header={header}>
        <AppCard testID="reset-password-success" style={styles.form}>
          <AppText variant="sectionTitle">{t('auth.resetSuccessTitle')}</AppText>
          <AppText variant="body" color={theme.tokens.textMuted}>
            {t('auth.resetSuccessBody')}
          </AppText>
          <PillButton testID="reset-password-go-to-login" variant="primary" onPress={goToLogin}>
            {t('auth.resetGoToLogin')}
          </PillButton>
        </AppCard>
      </AppScreen>
    );
  }

  return (
    <AppScreen testID="reset-password-scroll" header={header}>
      {!isOnline ? (
        <NoticeBanner
          testID="reset-password-offline"
          message={t('auth.recoveryOffline')}
          tone="info"
        />
      ) : null}

      <AppCard style={styles.form}>
        <AppText variant="body" color={theme.tokens.textMuted}>
          {t('auth.resetBody')}
        </AppText>
        <FormField
          testID="reset-password-password"
          label={t('auth.newPasswordLabel')}
          value={password}
          onChangeText={(value) => {
            setPassword(value);
            setFieldErrors((previous) => ({
              ...previous,
              password: undefined,
              confirmPassword: undefined,
            }));
            setSubmitError(null);
          }}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="new-password"
          errorText={fieldErrors.password ? t(fieldErrors.password) : null}
          helperText={t('auth.passwordHint')}
        />
        <FormField
          testID="reset-password-confirm"
          label={t('auth.confirmPasswordLabel')}
          value={confirmPassword}
          onChangeText={(value) => {
            setConfirmPassword(value);
            setFieldErrors((previous) => ({ ...previous, confirmPassword: undefined }));
            setSubmitError(null);
          }}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="new-password"
          errorText={fieldErrors.confirmPassword ? t(fieldErrors.confirmPassword) : null}
        />

        {submitError ? (
          <AppText
            variant="bodySecondary"
            color={theme.tokens.dangerText}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            testID="reset-password-error"
          >
            {t(submitError)}
          </AppText>
        ) : null}

        <PillButton
          testID="reset-password-submit"
          variant="primary"
          onPress={() => void onSubmit()}
          loading={submitting}
          disabled={submitting}
        >
          {submitting ? t('auth.resetSubmitting') : t('auth.resetSubmit')}
        </PillButton>

        {submitError === 'errors.invalid_password_reset' ? (
          <PillButton
            testID="reset-password-request-new"
            variant="outline"
            onPress={() => router.replace('/forgot-password')}
            disabled={submitting}
          >
            {t('auth.resetRequestNewLink')}
          </PillButton>
        ) : null}
      </AppCard>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.sm },
});
