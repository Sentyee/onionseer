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
  validateLoginForm,
  type FieldErrorKeys,
} from '@/src/features/auth/domain/validation';

export default function LoginScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const theme = useAppTheme();
  const login = useSessionStore((state) => state.login);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrorKeys<'email' | 'password'>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async () => {
    const errors = validateLoginForm({ email, password });
    setFieldErrors(errors);
    if (hasErrors(errors)) {
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      await login(email, password);
    } catch (error) {
      setSubmitError(apiErrorKey(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppScreen
      testID="login-scroll"
      header={<HeroHeader title={t('auth.loginTitle')} subtitle={t('auth.loginSubtitle')} />}
    >
      <AppCard style={styles.form}>
        <FormField
          testID="login-email"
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
          testID="login-password"
          label={t('auth.passwordLabel')}
          value={password}
          onChangeText={(value) => {
            setPassword(value);
            setFieldErrors((prev) => ({ ...prev, password: undefined }));
            setSubmitError(null);
          }}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="current-password"
          errorText={fieldErrors.password ? t(fieldErrors.password) : null}
        />

        <PillButton
          testID="login-forgot"
          variant="text"
          onPress={() => router.push('/forgot-password')}
          disabled={submitting}
          style={styles.forgot}
        >
          {t('auth.forgotLink')}
        </PillButton>

        {submitError ? (
          <AppText
            variant="bodySecondary"
            color={theme.tokens.dangerText}
            testID="login-error"
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
          >
            {t(submitError)}
          </AppText>
        ) : null}

        <PillButton
          testID="login-submit"
          variant="primary"
          onPress={() => void onSubmit()}
          loading={submitting}
          disabled={submitting}
        >
          {submitting ? t('auth.loggingIn') : t('auth.loginButton')}
        </PillButton>
      </AppCard>

      <View style={styles.footer}>
        <AppText variant="subtitle" color={theme.tokens.textMuted}>
          {t('auth.noAccount')}
        </AppText>
        <PillButton variant="text" onPress={() => router.push('/register')} disabled={submitting}>
          {t('auth.goToRegister')}
        </PillButton>
      </View>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.sm },
  forgot: { alignSelf: 'flex-end' },
  footer: { alignItems: 'center', gap: spacing.xxs, marginTop: spacing.xs },
});
