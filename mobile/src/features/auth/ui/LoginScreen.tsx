import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, HelperText, Text, TextInput } from 'react-native-paper';
import { useTranslation } from 'react-i18next';

import { apiErrorKey } from '@/src/core/network/apiError';
import { ScreenContainer } from '@/src/core/ui/ScreenContainer';
import { useSessionStore } from '@/src/features/auth/data/sessionStore';
import {
  hasErrors,
  validateLoginForm,
  type FieldErrorKeys,
} from '@/src/features/auth/domain/validation';

export default function LoginScreen() {
  const { t } = useTranslation();
  const router = useRouter();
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
    <ScreenContainer>
      <View style={styles.header}>
        <Text variant="headlineMedium">{t('auth.loginTitle')}</Text>
        <Text variant="bodyMedium" style={styles.subtitle}>
          {t('auth.loginSubtitle')}
        </Text>
      </View>

      <TextInput
        testID="login-email"
        mode="outlined"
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
        error={Boolean(fieldErrors.email)}
      />
      {fieldErrors.email ? (
        <HelperText type="error" visible>
          {t(fieldErrors.email)}
        </HelperText>
      ) : null}

      <TextInput
        testID="login-password"
        mode="outlined"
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
        error={Boolean(fieldErrors.password)}
      />
      {fieldErrors.password ? (
        <HelperText type="error" visible>
          {t(fieldErrors.password)}
        </HelperText>
      ) : null}

      {submitError ? (
        <HelperText type="error" visible testID="login-error">
          {t(submitError)}
        </HelperText>
      ) : null}

      <Button
        testID="login-submit"
        mode="contained"
        onPress={() => void onSubmit()}
        loading={submitting}
        disabled={submitting}
      >
        {submitting ? t('auth.loggingIn') : t('auth.loginButton')}
      </Button>

      <View style={styles.footer}>
        <Text variant="bodyMedium">{t('auth.noAccount')}</Text>
        <Button mode="text" onPress={() => router.push('/register')} disabled={submitting}>
          {t('auth.goToRegister')}
        </Button>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: { gap: 8, marginBottom: 8 },
  subtitle: { opacity: 0.75 },
  footer: { alignItems: 'center', marginTop: 8 },
});
