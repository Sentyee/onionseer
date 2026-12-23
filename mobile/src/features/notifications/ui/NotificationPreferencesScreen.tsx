import { Redirect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  ActivityIndicator,
  Button,
  HelperText,
  Surface,
  Switch,
  Text,
  TextInput,
  useTheme,
} from 'react-native-paper';
import { useTranslation } from 'react-i18next';

import { apiErrorKey } from '@/src/core/network/apiError';
import { useIsOnline } from '@/src/core/network/useIsOnline';
import { ScreenContainer } from '@/src/core/ui/ScreenContainer';
import { useSessionStore } from '@/src/features/auth/data/sessionStore';
import { listCachedHouseholds } from '@/src/features/household/data/householdRepository';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  notificationPreferencesToForm,
  validateNotificationPreferencesForm,
  type NotificationPreferencesFormErrors,
  type NotificationPreferencesFormValues,
} from '@/src/features/notifications/domain/notificationPreferences';
import { getAppDatabase, getNotificationPreferencesApi } from '@/src/services';

export default function NotificationPreferencesScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const theme = useTheme();
  const isOnline = useIsOnline();
  const activeHouseholdId = useSessionStore((state) => state.activeHouseholdId);

  const household = useMemo(() => {
    if (!activeHouseholdId) {
      return null;
    }
    return (
      listCachedHouseholds(getAppDatabase()).find((item) => item.id === activeHouseholdId) ?? null
    );
  }, [activeHouseholdId]);

  const [values, setValues] = useState<NotificationPreferencesFormValues>(() =>
    notificationPreferencesToForm(DEFAULT_NOTIFICATION_PREFERENCES),
  );
  const [errors, setErrors] = useState<NotificationPreferencesFormErrors>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    if (!activeHouseholdId) {
      return;
    }
    // Deja el setState fuera del cuerpo síncrono del efecto (evita cascadas).
    await Promise.resolve();
    setSaved(false);
    setSaveError(null);
    if (!isOnline) {
      setLoading(false);
      setLoadError('notifications.preferences.offline');
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const remote = await getNotificationPreferencesApi().get(activeHouseholdId);
      setValues(notificationPreferencesToForm(remote));
      setErrors({});
    } catch (error) {
      setLoadError(apiErrorKey(error));
    } finally {
      setLoading(false);
    }
  }, [activeHouseholdId, isOnline]);

  useEffect(() => {
    let active = true;
    void (async () => {
      await Promise.resolve();
      if (active) {
        await load();
      }
    })();
    return () => {
      active = false;
    };
  }, [load]);

  if (!activeHouseholdId || !household) {
    return <Redirect href="/households" />;
  }

  const updateDays = (text: string) => {
    setValues((current) => ({ ...current, daysBeforeDefault: text }));
    setErrors((current) => ({ ...current, daysBeforeDefault: undefined }));
    setSaved(false);
    setSaveError(null);
  };

  const updateSummary = (value: boolean) => {
    setValues((current) => ({ ...current, dailySummary: value }));
    setSaved(false);
    setSaveError(null);
  };

  const updateTime = (text: string) => {
    setValues((current) => ({ ...current, summaryTime: text }));
    setErrors((current) => ({ ...current, summaryTime: undefined }));
    setSaved(false);
    setSaveError(null);
  };

  const onSave = async () => {
    const result = validateNotificationPreferencesForm(values);
    setErrors(result.errors);
    setSaved(false);
    setSaveError(null);
    if (!result.value) {
      return;
    }
    if (!isOnline) {
      setSaveError('notifications.preferences.offline');
      return;
    }
    setSaving(true);
    try {
      const savedPreferences = await getNotificationPreferencesApi().save(
        activeHouseholdId,
        result.value,
      );
      setValues(notificationPreferencesToForm(savedPreferences));
      setSaved(true);
    } catch (error) {
      setSaveError(apiErrorKey(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenContainer testID="notifications-scroll">
      <View style={styles.header}>
        <Button
          testID="notifications-back"
          mode="text"
          compact
          onPress={() => router.back()}
          style={styles.backButton}
        >
          {t('notifications.preferences.back')}
        </Button>
        <Text variant="headlineSmall">{t('notifications.preferences.title')}</Text>
        <Text variant="bodyMedium" style={styles.subtitle}>
          {t('notifications.preferences.subtitle', { household: household.name })}
        </Text>
      </View>

      {!isOnline ? (
        <Surface
          elevation={0}
          style={[styles.notice, { backgroundColor: theme.colors.secondaryContainer }]}
        >
          <Text testID="notifications-offline">{t('notifications.preferences.offline')}</Text>
        </Surface>
      ) : null}

      {loading ? (
        <View testID="notifications-loading" style={styles.loading}>
          <ActivityIndicator />
          <Text variant="bodyMedium">{t('notifications.preferences.loading')}</Text>
        </View>
      ) : loadError ? (
        <Surface elevation={1} style={styles.card}>
          <Text testID="notifications-load-error" variant="bodyMedium">
            {t(loadError)}
          </Text>
          <Button
            testID="notifications-retry"
            mode="outlined"
            onPress={() => void load()}
            disabled={!isOnline}
          >
            {t('notifications.preferences.retry')}
          </Button>
        </Surface>
      ) : (
        <Surface elevation={1} style={styles.card}>
          <Text variant="bodyMedium">{t('notifications.preferences.intro')}</Text>

          <TextInput
            testID="notifications-days"
            mode="outlined"
            label={t('notifications.preferences.daysLabel')}
            value={values.daysBeforeDefault}
            onChangeText={updateDays}
            keyboardType="number-pad"
            error={Boolean(errors.daysBeforeDefault)}
          />
          {errors.daysBeforeDefault ? (
            <HelperText type="error" testID="notifications-days-error" visible>
              {t(errors.daysBeforeDefault)}
            </HelperText>
          ) : (
            <HelperText type="info" visible>
              {t('notifications.preferences.daysHelper')}
            </HelperText>
          )}

          <View style={styles.switchRow}>
            <View style={styles.switchText}>
              <Text variant="titleSmall">{t('notifications.preferences.summaryLabel')}</Text>
              <Text variant="bodySmall" style={styles.subtitle}>
                {t('notifications.preferences.summaryHelper')}
              </Text>
            </View>
            <Switch
              testID="notifications-summary"
              value={values.dailySummary}
              onValueChange={updateSummary}
            />
          </View>

          <TextInput
            testID="notifications-time"
            mode="outlined"
            label={t('notifications.preferences.timeLabel')}
            value={values.summaryTime}
            onChangeText={updateTime}
            placeholder="09:00"
            autoCapitalize="none"
            autoCorrect={false}
            error={Boolean(errors.summaryTime)}
          />
          {errors.summaryTime ? (
            <HelperText type="error" testID="notifications-time-error" visible>
              {t(errors.summaryTime)}
            </HelperText>
          ) : (
            <HelperText type="info" visible>
              {t('notifications.preferences.timeHelper')}
            </HelperText>
          )}

          {saveError ? (
            <HelperText type="error" testID="notifications-save-error" visible>
              {t(saveError)}
            </HelperText>
          ) : null}

          {saved ? (
            <Surface
              elevation={0}
              style={[styles.saved, { backgroundColor: theme.colors.primaryContainer }]}
            >
              <Text testID="notifications-saved" variant="bodySmall">
                {t('notifications.preferences.saved')}
              </Text>
            </Surface>
          ) : null}

          <Button
            testID="notifications-save"
            mode="contained"
            onPress={() => void onSave()}
            loading={saving}
            disabled={saving || !isOnline}
          >
            {saving ? t('notifications.preferences.saving') : t('notifications.preferences.save')}
          </Button>
        </Surface>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: { gap: 4 },
  backButton: { alignSelf: 'flex-start' },
  subtitle: { opacity: 0.75 },
  notice: { padding: 12, borderRadius: 12 },
  loading: { alignItems: 'center', gap: 8, paddingVertical: 24 },
  card: { padding: 16, borderRadius: 16, gap: 8 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 4,
  },
  switchText: { flex: 1, gap: 2 },
  saved: { padding: 10, borderRadius: 12 },
});
