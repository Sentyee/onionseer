import { Redirect, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useIsOnline } from '@/src/core/network/useIsOnline';
import { AppBottomNav } from '@/src/core/ui/AppBottomNav';
import { AppScreen } from '@/src/core/ui/AppScreen';
import { AppText } from '@/src/core/ui/AppText';
import { Badge } from '@/src/core/ui/Badge';
import { HeroHeader } from '@/src/core/ui/HeroHeader';
import { ListRow } from '@/src/core/ui/ListRow';
import { PillButton } from '@/src/core/ui/PillButton';
import { NoticeBanner } from '@/src/core/ui/StateViews';
import { useAppTheme } from '@/src/core/ui/theme';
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
  const [loggingOut, setLoggingOut] = useState(false);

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
