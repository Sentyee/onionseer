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
  validateRegisterForm,
  type FieldErrorKeys,
} from '@/src/features/auth/domain/validation';

export default function RegisterScreen() {
  const { t } = useTranslation();
  const router = useRouter();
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
    <ScreenContainer>
      <View style={styles.header}>
        <Text variant="headlineMedium">{t('auth.registerTitle')}</Text>
        <Text variant="bodyMedium" style={styles.subtitle}>
          {t('auth.registerSubtitle')}
        </Text>
      </View>

      <TextInput
        testID="register-name"
        mode="outlined"
        label={t('auth.displayNameLabel')}
        value={displayName}
        onChangeText={(value) => {
          setDisplayName(value);
          setFieldErrors((prev) => ({ ...prev, displayName: undefined }));
          setSubmitError(null);
        }}
        autoComplete="name"
        error={Boolean(fieldErrors.displayName)}
      />
      {fieldErrors.displayName ? (
        <HelperText type="error" visible>
          {t(fieldErrors.displayName)}
        </HelperText>
      ) : null}

      <TextInput
        testID="register-email"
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
        testID="register-password"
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
        autoComplete="new-password"
        error={Boolean(fieldErrors.password)}
      />
      <HelperText type={fieldErrors.password ? 'error' : 'info'} visible>
        {fieldErrors.password ? t(fieldErrors.password) : t('auth.passwordHint')}
      </HelperText>

      {submitError ? (
        <HelperText type="error" visible testID="register-error">
          {t(submitError)}
        </HelperText>
      ) : null}

      <Button
        testID="register-submit"
        mode="contained"
        onPress={() => void onSubmit()}
        loading={submitting}
        disabled={submitting}
      >
        {submitting ? t('auth.registering') : t('auth.registerButton')}
      </Button>

      <View style={styles.footer}>
        <Text variant="bodyMedium">{t('auth.haveAccount')}</Text>
        <Button mode="text" onPress={() => router.back()} disabled={submitting}>
          {t('auth.goToLogin')}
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
