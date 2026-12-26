import { Redirect, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { apiErrorKey } from '@/src/core/network/apiError';
import { useIsOnline } from '@/src/core/network/useIsOnline';
import { AppBottomNav } from '@/src/core/ui/AppBottomNav';
import { AppCard } from '@/src/core/ui/AppCard';
import { AppScreen } from '@/src/core/ui/AppScreen';
import { AppText } from '@/src/core/ui/AppText';
import { Badge } from '@/src/core/ui/Badge';
import { HeroHeader } from '@/src/core/ui/HeroHeader';
import { ListRow } from '@/src/core/ui/ListRow';
import { PillButton } from '@/src/core/ui/PillButton';
import { SelectablePill } from '@/src/core/ui/SelectablePill';
import { NoticeBanner } from '@/src/core/ui/StateViews';
import { useAppTheme } from '@/src/core/ui/theme';
import {
  THEME_MODES,
  useThemePreferenceStore,
  writeThemeMode,
  type ThemeMode,
} from '@/src/core/ui/themePreference';
import { spacing } from '@/src/core/ui/tokens';
import { useSessionStore } from '@/src/features/auth/data/sessionStore';
import { listCachedHouseholds } from '@/src/features/household/data/householdRepository';
import { getAppDatabase } from '@/src/services';

export default function SettingsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const theme = useAppTheme();
  const isOnline = useIsOnline();
  const activeHouseholdId = useSessionStore((state) => state.activeHouseholdId);
  const logout = useSessionStore((state) => state.logout);
  const deleteAccount = useSessionStore((state) => state.deleteAccount);
  const themeMode = useThemePreferenceStore((state) => state.mode);
  const setThemeMode = useThemePreferenceStore((state) => state.setMode);

  const [loggingOut, setLoggingOut] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const household = useMemo(() => {
    if (!activeHouseholdId) {
      return null;
    }
    return (
      listCachedHouseholds(getAppDatabase()).find((item) => item.id === activeHouseholdId) ?? null
    );
  }, [activeHouseholdId]);

  if (!activeHouseholdId || !household) {
    return <Redirect href="/households" />;
  }

  const onLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
    } catch {
      // El logout local se completa aunque falle la revocación en el servidor.
    } finally {
      setLoggingOut(false);
    }
  };

  const onSelectTheme = (mode: ThemeMode) => {
    setThemeMode(mode);
    try {
      writeThemeMode(getAppDatabase(), mode);
    } catch {
      // Si la base local no está disponible, el cambio se aplica en esta sesión.
    }
  };

  const onConfirmDelete = async () => {
    if (!isOnline) {
      setDeleteError('settings.deleteAccount.offline');
      return;
    }
    setDeletingAccount(true);
    setDeleteError(null);
    try {
      await deleteAccount();
      setConfirmingDelete(false);
    } catch (error) {
      setDeleteError(apiErrorKey(error));
    } finally {
      setDeletingAccount(false);
    }
  };

  const offlineDeleteNotice = !isOnline ? (
    <AppText
      variant="bodySecondary"
      color={theme.tokens.textMuted}
      testID="settings-delete-account-offline"
    >
      {t('settings.deleteAccount.offline')}
    </AppText>
  ) : null;

  return (
    <AppScreen
      testID="settings-scroll"
      bottomNav={<AppBottomNav active="settings" />}
      header={
        <HeroHeader
          title={t('settings.title')}
          subtitle={t('settings.subtitle', { household: household.name })}
        />
      }
    >
      {!isOnline ? (
        <NoticeBanner
          tone="info"
          testID="settings-offline-notice"
          message={t('settings.offlineNotice')}
        />
      ) : null}

      <AppText variant="sectionTitle">{t('settings.householdSection')}</AppText>
      <ListRow
        testID="settings-current-household"
        title={household.name}
        subtitle={
          household.role === 'ADMIN' ? t('households.roleAdmin') : t('households.roleMember')
        }
        right={<Badge tone="success" label={t('households.activeBadge')} />}
      />
      <ListRow
        testID="settings-change-household"
        title={t('settings.changeHousehold')}
        subtitle={t('settings.changeHouseholdBody')}
        onPress={() => router.push('/households')}
        right={
          <AppText variant="dataLarge" color={theme.tokens.textMuted}>
            ›
          </AppText>
        }
      />
      <ListRow
        testID="settings-products"
        title={t('settings.products')}
        subtitle={t('settings.productsBody')}
        onPress={() => router.push('/products')}
        right={
          <AppText variant="dataLarge" color={theme.tokens.textMuted}>
            ›
          </AppText>
        }
      />
      <ListRow
        testID="settings-notifications"
        title={t('settings.notifications')}
        subtitle={t('settings.notificationsBody')}
        onPress={() => router.push('/notifications')}
        right={
          <AppText variant="dataLarge" color={theme.tokens.textMuted}>
            ›
          </AppText>
        }
      />
      <ListRow
        testID="settings-receipts"
        title={t('settings.receipts')}
        subtitle={t('settings.receiptsBody')}
        onPress={() => router.push('/receipts')}
        right={
          <AppText variant="dataLarge" color={theme.tokens.textMuted}>
            ›
          </AppText>
        }
      />
      <ListRow
        testID="settings-prices"
        title={t('settings.prices')}
        subtitle={t('settings.pricesBody')}
        onPress={() => router.push('/prices')}
        right={
          <AppText variant="dataLarge" color={theme.tokens.textMuted}>
            ›
          </AppText>
        }
      />
      <ListRow
        testID="settings-stats"
        title={t('settings.stats')}
        subtitle={t('settings.statsBody')}
        onPress={() => router.push('/stats')}
        right={
          <AppText variant="dataLarge" color={theme.tokens.textMuted}>
            ›
          </AppText>
        }
      />
      {__DEV__ ? (
        <ListRow
          testID="settings-receipt-ocr-test"
          title={t('settings.receiptOcrTest')}
          subtitle={t('settings.receiptOcrTestBody')}
          onPress={() => router.push('/receipts-ocr-test')}
          right={
            <AppText variant="dataLarge" color={theme.tokens.textMuted}>
              ›
            </AppText>
          }
        />
      ) : null}

      <AppText variant="sectionTitle">{t('settings.appearanceSection')}</AppText>
      <AppCard testID="settings-appearance" style={styles.card}>
        <AppText variant="itemTitle">{t('settings.appearance.title')}</AppText>
        <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
          {t('settings.appearance.body')}
        </AppText>
        <View style={styles.themeRow}>
          {THEME_MODES.map((mode) => (
            <SelectablePill
              key={mode}
              testID={`settings-theme-${mode}`}
              label={t(`settings.appearance.${mode}`)}
              selected={themeMode === mode}
              onPress={() => onSelectTheme(mode)}
              style={styles.themePill}
            />
          ))}
        </View>
      </AppCard>

      <AppText variant="sectionTitle">{t('settings.accountSection')}</AppText>
      <PillButton
        testID="settings-logout"
        variant="dangerText"
        onPress={() => void onLogout()}
        loading={loggingOut}
        disabled={loggingOut}
      >
        {loggingOut ? t('settings.loggingOut') : t('settings.logout')}
      </PillButton>

      <AppCard testID="settings-delete-account-card" style={styles.card}>
        <AppText variant="itemTitle">{t('settings.deleteAccount.title')}</AppText>
        <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
          {t('settings.deleteAccount.body')}
        </AppText>
        {!confirmingDelete ? (
          <>
            {offlineDeleteNotice}
            <PillButton
              testID="settings-delete-account"
              variant="dangerText"
              onPress={() => {
                setConfirmingDelete(true);
                setDeleteError(null);
              }}
              disabled={!isOnline || deletingAccount}
              style={styles.deleteButton}
            >
              {t('settings.deleteAccount.button')}
            </PillButton>
          </>
        ) : (
          <View testID="settings-delete-account-confirm" style={styles.confirm}>
            <AppText variant="itemTitle">{t('settings.deleteAccount.confirmTitle')}</AppText>
            <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
              {t('settings.deleteAccount.confirmBody')}
            </AppText>
            {offlineDeleteNotice}
            {deleteError ? (
              <AppText
                variant="bodySecondary"
                color={theme.tokens.dangerText}
                accessibilityRole="alert"
                accessibilityLiveRegion="polite"
                testID="settings-delete-account-error"
              >
                {t(deleteError)}
              </AppText>
            ) : null}
            <PillButton
              testID="settings-delete-account-confirm-button"
              variant="danger"
              onPress={() => void onConfirmDelete()}
              loading={deletingAccount}
              disabled={!isOnline || deletingAccount}
              style={styles.deleteButton}
            >
              {deletingAccount
                ? t('settings.deleteAccount.deleting')
                : t('settings.deleteAccount.confirmButton')}
            </PillButton>
            <PillButton
              testID="settings-delete-account-cancel"
              variant="text"
              onPress={() => {
                setConfirmingDelete(false);
                setDeleteError(null);
              }}
              disabled={deletingAccount}
            >
              {t('settings.deleteAccount.cancel')}
            </PillButton>
          </View>
        )}
      </AppCard>

      <AppText variant="sectionTitle">{t('settings.aboutSection')}</AppText>
      <ListRow
        testID="settings-licenses"
        title={t('settings.licenses')}
        subtitle={t('settings.licensesBody')}
        onPress={() => router.push('/licenses')}
        right={
          <AppText variant="dataLarge" color={theme.tokens.textMuted}>
            ›
          </AppText>
        }
      />
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.xs },
  themeRow: { flexDirection: 'row', gap: spacing.xs, marginTop: spacing.xxs },
  themePill: { flex: 1, paddingHorizontal: spacing.sm },
  deleteButton: { alignSelf: 'flex-start' },
  confirm: { gap: spacing.xs, paddingTop: spacing.xxs },
});
