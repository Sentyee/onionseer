import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { apiErrorKey } from '@/src/core/network/apiError';
import { AppCard } from '@/src/core/ui/AppCard';
import { AppScreen } from '@/src/core/ui/AppScreen';
import { AppText } from '@/src/core/ui/AppText';
import { FormField } from '@/src/core/ui/FormField';
import { HeroHeader } from '@/src/core/ui/HeroHeader';
import { PillButton } from '@/src/core/ui/PillButton';
import { useAppTheme } from '@/src/core/ui/theme';
import { spacing } from '@/src/core/ui/tokens';
import { useSessionStore } from '@/src/features/auth/data/sessionStore';
import {
  hasErrors,
  validateRegisterForm,
  type FieldErrorKeys,
} from '@/src/features/auth/domain/validation';

export default function RegisterScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const theme = useAppTheme();
  const register = useSessionStore((state) => state.register);

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<
    FieldErrorKeys<'displayName' | 'email' | 'password'>
  >({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async () => {
    const errors = validateRegisterForm({ displayName, email, password });
    setFieldErrors(errors);
    if (hasErrors(errors)) {
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      await register({ displayName, email, password });
    } catch (error) {
      setSubmitError(apiErrorKey(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppScreen
      testID="register-scroll"
      header={<HeroHeader title={t('auth.registerTitle')} subtitle={t('auth.registerSubtitle')} />}
    >
      <AppCard style={styles.form}>
        <FormField
          testID="register-name"
          label={t('auth.displayNameLabel')}
          value={displayName}
          onChangeText={(value) => {
            setDisplayName(value);
            setFieldErrors((prev) => ({ ...prev, displayName: undefined }));
            setSubmitError(null);
          }}
          autoComplete="name"
          errorText={fieldErrors.displayName ? t(fieldErrors.displayName) : null}
        />

        <FormField
          testID="register-email"
          label={t('auth.emailLabel')}
          value={email}
          onChangeText={(value) => {
            setEmail(value);
            setFieldErrors((prev) => ({ ...prev, email: undefined }));
            setSubmitError(null);
          }}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          autoComplete="email"
          errorText={fieldErrors.email ? t(fieldErrors.email) : null}
        />

        <FormField
          testID="register-password"
          label={t('auth.passwordLabel')}
          value={password}
          onChangeText={(value) => {
            setPassword(value);
            setFieldErrors((prev) => ({ ...prev, password: undefined }));
            setSubmitError(null);
          }}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="new-password"
          errorText={fieldErrors.password ? t(fieldErrors.password) : null}
          helperText={t('auth.passwordHint')}
        />

        {submitError ? (
          <AppText
            variant="bodySecondary"
            color={theme.tokens.dangerText}
            testID="register-error"
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
          >
            {t(submitError)}
          </AppText>
        ) : null}

        <PillButton
          testID="register-submit"
          variant="primary"
          onPress={() => void onSubmit()}
          loading={submitting}
          disabled={submitting}
        >
          {submitting ? t('auth.registering') : t('auth.registerButton')}
        </PillButton>
      </AppCard>

      <View style={styles.footer}>
        <AppText variant="subtitle" color={theme.tokens.textMuted}>
          {t('auth.haveAccount')}
        </AppText>
        <PillButton variant="text" onPress={() => router.back()} disabled={submitting}>
          {t('auth.goToLogin')}
        </PillButton>
      </View>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.sm },
  footer: { alignItems: 'center', gap: spacing.xxs, marginTop: spacing.xs },
});
