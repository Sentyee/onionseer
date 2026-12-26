import { Redirect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Switch } from 'react-native-paper';
import { useTranslation } from 'react-i18next';

import { apiErrorKey } from '@/src/core/network/apiError';
import { useIsOnline } from '@/src/core/network/useIsOnline';
import { AppIconButton as IconButton } from '@/src/core/ui/AppIconButton';
import { AppCard } from '@/src/core/ui/AppCard';
import { AppScreen } from '@/src/core/ui/AppScreen';
import { AppText } from '@/src/core/ui/AppText';
import { FormField } from '@/src/core/ui/FormField';
import { HeroHeader } from '@/src/core/ui/HeroHeader';
import { PillButton } from '@/src/core/ui/PillButton';
import { LoadingState, NoticeBanner } from '@/src/core/ui/StateViews';
import { useAppTheme } from '@/src/core/ui/theme';
import { spacing } from '@/src/core/ui/tokens';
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
  const theme = useAppTheme();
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
    <AppScreen
      testID="notifications-scroll"
      header={
        <HeroHeader
          title={t('notifications.preferences.title')}
          subtitle={t('notifications.preferences.subtitle', { household: household.name })}
          actions={
            <IconButton
              testID="notifications-back"
              icon="arrow-left"
              iconColor={theme.tokens.onPrimary}
              accessibilityLabel={t('notifications.preferences.back')}
              onPress={() => router.back()}
            />
          }
        />
      }
    >
      {!isOnline ? (
        <NoticeBanner
          tone="info"
          testID="notifications-offline"
          message={t('notifications.preferences.offline')}
        />
      ) : null}

      {loading ? (
        <LoadingState
          testID="notifications-loading"
          label={t('notifications.preferences.loading')}
        />
      ) : loadError ? (
        <AppCard>
          <AppText
            testID="notifications-load-error"
            variant="body"
            color={theme.tokens.dangerText}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
          >
            {t(loadError)}
          </AppText>
          <PillButton
            testID="notifications-retry"
            variant="outline"
            onPress={() => void load()}
            disabled={!isOnline}
          >
            {t('notifications.preferences.retry')}
          </PillButton>
        </AppCard>
      ) : (
        <AppCard style={styles.card}>
          <FormField
            testID="notifications-days"
            label={t('notifications.preferences.daysLabel')}
            value={values.daysBeforeDefault}
            onChangeText={updateDays}
            keyboardType="number-pad"
            errorText={errors.daysBeforeDefault ? t(errors.daysBeforeDefault) : null}
            errorTestID="notifications-days-error"
            helperText={t('notifications.preferences.daysHelper')}
          />

          <View style={styles.switchRow}>
            <View style={styles.switchText}>
              <AppText variant="itemTitle">{t('notifications.preferences.summaryLabel')}</AppText>
              <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
                {t('notifications.preferences.summaryHelper')}
              </AppText>
            </View>
            <Switch
              testID="notifications-summary"
              accessibilityLabel={t('notifications.preferences.summaryLabel')}
              value={values.dailySummary}
              onValueChange={updateSummary}
            />
          </View>

          <FormField
            testID="notifications-time"
            label={t('notifications.preferences.timeLabel')}
            value={values.summaryTime}
            onChangeText={updateTime}
            placeholder="09:00"
            autoCapitalize="none"
            autoCorrect={false}
            errorText={errors.summaryTime ? t(errors.summaryTime) : null}
            errorTestID="notifications-time-error"
            helperText={t('notifications.preferences.timeHelper')}
          />

          {saveError ? (
            <AppText
              testID="notifications-save-error"
              variant="bodySecondary"
              color={theme.tokens.dangerText}
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
            >
              {t(saveError)}
            </AppText>
          ) : null}

          {saved ? (
            <NoticeBanner
              tone="success"
              testID="notifications-saved"
              message={t('notifications.preferences.saved')}
            />
          ) : null}

          <PillButton
            testID="notifications-save"
            variant="primary"
            onPress={() => void onSave()}
            loading={saving}
            disabled={saving || !isOnline}
          >
            {saving ? t('notifications.preferences.saving') : t('notifications.preferences.save')}
          </PillButton>
        </AppCard>
      )}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingVertical: spacing.xxs,
  },
  switchText: { flex: 1, gap: 2 },
});
