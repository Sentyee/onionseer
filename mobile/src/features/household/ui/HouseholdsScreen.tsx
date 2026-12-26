import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { apiErrorKey } from '@/src/core/network/apiError';
import { useIsOnline } from '@/src/core/network/useIsOnline';
import { AppCard } from '@/src/core/ui/AppCard';
import { AppScreen } from '@/src/core/ui/AppScreen';
import { AppText } from '@/src/core/ui/AppText';
import { Badge } from '@/src/core/ui/Badge';
import { FormField } from '@/src/core/ui/FormField';
import { HeroHeader } from '@/src/core/ui/HeroHeader';
import { ListRow } from '@/src/core/ui/ListRow';
import { PillButton } from '@/src/core/ui/PillButton';
import { EmptyState, NoticeBanner } from '@/src/core/ui/StateViews';
import { useAppTheme } from '@/src/core/ui/theme';
import { spacing } from '@/src/core/ui/tokens';
import { useSessionStore } from '@/src/features/auth/data/sessionStore';
import {
  listCachedHouseholds,
  replaceHouseholdsCache,
  upsertHousehold,
} from '@/src/features/household/data/householdRepository';
import type { Household } from '@/src/features/household/domain/household';
import {
  validateHouseholdName,
  validateJoinCode,
} from '@/src/features/household/domain/validation';
import { getAppDatabase, getHouseholdApi } from '@/src/services';

export default function HouseholdsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const theme = useAppTheme();
  const isOnline = useIsOnline();

  const activeHouseholdId = useSessionStore((state) => state.activeHouseholdId);
  const selectHousehold = useSessionStore((state) => state.selectHousehold);
  const syncActiveHousehold = useSessionStore((state) => state.syncActiveHousehold);
  const logout = useSessionStore((state) => state.logout);

  const [households, setHouseholds] = useState<Household[]>(() =>
    listCachedHouseholds(getAppDatabase()),
  );
  const [createName, setCreateName] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  const reloadFromCache = useCallback(() => {
    setHouseholds(listCachedHouseholds(getAppDatabase()));
    syncActiveHousehold();
  }, [syncActiveHousehold]);

  const refreshMutation = useMutation({
    mutationFn: async () => {
      const remote = await getHouseholdApi().listAll();
      replaceHouseholdsCache(getAppDatabase(), remote);
      return remote;
    },
    onSuccess: () => {
      setRefreshError(null);
      reloadFromCache();
    },
    onError: (error) => {
      setRefreshError(apiErrorKey(error));
    },
  });

  const createMutation = useMutation({
    mutationFn: async (name: string) => {
      const household = await getHouseholdApi().create(name);
      upsertHousehold(getAppDatabase(), household);
      return household;
    },
    onSuccess: (household) => {
      setCreateName('');
      setCreateError(null);
      reloadFromCache();
      selectHousehold(household.id);
      router.replace('/');
    },
    onError: (error) => {
      setCreateError(apiErrorKey(error));
    },
  });

  const joinMutation = useMutation({
    mutationFn: async (code: string) => {
      const household = await getHouseholdApi().join(code);
      upsertHousehold(getAppDatabase(), household);
      return household;
    },
    onSuccess: (household) => {
      setJoinCode('');
      setJoinError(null);
      reloadFromCache();
      selectHousehold(household.id);
      router.replace('/');
    },
    onError: (error) => {
      setJoinError(apiErrorKey(error));
    },
  });

  const { mutate: refresh } = refreshMutation;

  // Al entrar (si hay red) y cada vez que vuelve la conexión se refresca la
  // caché desde la API. La lista inicial ya sale de SQLite en el useState.
  useEffect(() => {
    if (isOnline) {
      refresh();
    }
  }, [isOnline, refresh]);

  const onCreate = () => {
    const errorKey = validateHouseholdName(createName);
    setCreateError(errorKey);
    if (errorKey) {
      return;
    }
    createMutation.mutate(createName.trim());
  };

  const onJoin = () => {
    const errorKey = validateJoinCode(joinCode);
    setJoinError(errorKey);
    if (errorKey) {
      return;
    }
    joinMutation.mutate(joinCode.trim());
  };

  const onSelect = (householdId: string) => {
    if (selectHousehold(householdId)) {
      router.replace('/');
    }
  };

  const onLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
    } catch {
      // logout ya limpia la sesión local aunque falle el servidor
    } finally {
      setLoggingOut(false);
    }
  };

  const busy =
    loggingOut || refreshMutation.isPending || createMutation.isPending || joinMutation.isPending;

  return (
    <AppScreen testID="households-scroll" header={<HeroHeader title={t('households.title')} />}>
      {!isOnline ? (
        <NoticeBanner tone="info" message={t('households.offlineNotice')} testID="offline-notice" />
      ) : null}

      {households.length === 0 ? (
        <EmptyState title={t('households.emptyTitle')} description={t('households.emptyBody')} />
      ) : (
        <View style={styles.list}>
          {households.map((household) => {
            const isActive = household.id === activeHouseholdId;
            return (
              <ListRow
                key={household.id}
                testID={`household-${household.id}`}
                title={household.name}
                subtitle={
                  household.role === 'ADMIN'
                    ? t('households.roleAdmin')
                    : t('households.roleMember')
                }
                style={isActive ? { backgroundColor: theme.tokens.primarySoft } : undefined}
                right={
                  isActive ? (
                    <Badge
                      label={t('households.activeBadge')}
                      tone="success"
                      labelTestID="active-household-badge"
                    />
                  ) : (
                    <AppText variant="button" color={theme.tokens.primaryText}>
                      {t('households.selectButton')}
                    </AppText>
                  )
                }
                onPress={() => onSelect(household.id)}
              />
            );
          })}
        </View>
      )}

      <PillButton
        testID="households-refresh"
        variant="text"
        onPress={() => refresh()}
        loading={refreshMutation.isPending}
        disabled={!isOnline || busy}
      >
        {refreshMutation.isPending ? t('households.refreshing') : t('households.refreshButton')}
      </PillButton>
      {refreshError ? (
        <AppText
          variant="bodySecondary"
          color={theme.tokens.dangerText}
          testID="refresh-error"
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
        >
          {t(refreshError)}
        </AppText>
      ) : null}

      <AppCard style={styles.form}>
        <AppText variant="sectionTitle">{t('households.createTitle')}</AppText>
        <FormField
          testID="create-household-name"
          label={t('households.nameLabel')}
          placeholder={t('households.namePlaceholder')}
          value={createName}
          onChangeText={(value) => {
            setCreateName(value);
            setCreateError(null);
          }}
          errorText={createError ? t(createError) : null}
          errorTestID="create-household-error"
        />
        <PillButton
          testID="create-household-submit"
          variant="primary"
          onPress={onCreate}
          loading={createMutation.isPending}
          disabled={!isOnline || busy}
        >
          {createMutation.isPending ? t('households.creating') : t('households.createButton')}
        </PillButton>
      </AppCard>

      <AppCard style={styles.form}>
        <AppText variant="sectionTitle">{t('households.joinTitle')}</AppText>
        <FormField
          testID="join-household-code"
          label={t('households.codeLabel')}
          placeholder={t('households.codePlaceholder')}
          value={joinCode}
          onChangeText={(value) => {
            setJoinCode(value);
            setJoinError(null);
          }}
          autoCapitalize="characters"
          autoCorrect={false}
          errorText={joinError ? t(joinError) : null}
          errorTestID="join-household-error"
        />
        <PillButton
          testID="join-household-submit"
          variant="tonal"
          onPress={onJoin}
          loading={joinMutation.isPending}
          disabled={!isOnline || busy}
        >
          {joinMutation.isPending ? t('households.joining') : t('households.joinButton')}
        </PillButton>
      </AppCard>

      <PillButton
        testID="households-logout"
        variant="dangerText"
        onPress={() => void onLogout()}
        loading={loggingOut}
        disabled={busy && !loggingOut}
      >
        {loggingOut ? t('home.loggingOut') : t('home.logout')}
      </PillButton>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  form: { gap: spacing.sm },
});
