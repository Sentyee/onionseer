import { useRouter } from 'expo-router';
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
import { NoticeBanner } from '@/src/core/ui/StateViews';
import { useAppTheme } from '@/src/core/ui/theme';
import { spacing } from '@/src/core/ui/tokens';
import {
  hasErrors,
  validateForgotPasswordForm,
  type FieldErrorKeys,
} from '@/src/features/auth/domain/validation';
import { getAuthApi } from '@/src/services';

export default function ForgotPasswordScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const theme = useAppTheme();
  const isOnline = useIsOnline();

  const [email, setEmail] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrorKeys<'email'>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  const goBack = () => {
    if (typeof router.canGoBack === 'function' && router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/login');
  };

  const onSubmit = async () => {
    const errors = validateForgotPasswordForm({ email });
    setFieldErrors(errors);
    if (hasErrors(errors)) {
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      await getAuthApi().forgotPassword(email.trim());
      setSent(true);
    } catch (error) {
      setSubmitError(apiErrorKey(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppScreen
      testID="forgot-password-scroll"
      header={
        <HeroHeader
          title={t('auth.forgotTitle')}
          subtitle={t('auth.forgotSubtitle')}
          actions={
            <IconButton
              testID="forgot-password-back"
              icon="arrow-left"
              iconColor={theme.tokens.onPrimary}
              accessibilityLabel={t('auth.back')}
              onPress={goBack}
            />
          }
        />
      }
    >
      {!isOnline ? (
        <NoticeBanner
          testID="forgot-password-offline"
          message={t('auth.recoveryOffline')}
          tone="info"
        />
      ) : null}

      {sent ? (
        <AppCard testID="forgot-password-sent" style={styles.form}>
          <AppText variant="sectionTitle">{t('auth.forgotSentTitle')}</AppText>
          <AppText variant="body" color={theme.tokens.textMuted}>
            {t('auth.forgotSentBody')}
          </AppText>
          <PillButton
            testID="forgot-password-back-to-login"
            variant="primary"
            onPress={() => router.replace('/login')}
          >
            {t('auth.backToLogin')}
          </PillButton>
        </AppCard>
      ) : (
        <AppCard style={styles.form}>
          <AppText variant="body" color={theme.tokens.textMuted}>
            {t('auth.forgotBody')}
          </AppText>
          <FormField
            testID="forgot-password-email"
            label={t('auth.emailLabel')}
            value={email}
            onChangeText={(value) => {
              setEmail(value);
              setFieldErrors((previous) => ({ ...previous, email: undefined }));
              setSubmitError(null);
            }}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            autoComplete="email"
            errorText={fieldErrors.email ? t(fieldErrors.email) : null}
          />

          {submitError ? (
            <AppText
              variant="bodySecondary"
              color={theme.tokens.dangerText}
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              testID="forgot-password-error"
            >
              {t(submitError)}
            </AppText>
          ) : null}

          <PillButton
            testID="forgot-password-submit"
            variant="primary"
            onPress={() => void onSubmit()}
            loading={submitting}
            disabled={submitting}
          >
            {submitting ? t('auth.forgotSubmitting') : t('auth.forgotSubmit')}
          </PillButton>
          <PillButton
            testID="forgot-password-cancel"
            variant="text"
            onPress={goBack}
            disabled={submitting}
          >
            {t('common.cancel')}
          </PillButton>
        </AppCard>
      )}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.sm },
});
