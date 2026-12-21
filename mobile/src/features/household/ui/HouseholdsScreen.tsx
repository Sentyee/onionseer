import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Card, HelperText, Surface, Text, TextInput, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';

import { apiErrorKey } from '@/src/core/network/apiError';
import { useIsOnline } from '@/src/core/network/useIsOnline';
import { ScreenContainer } from '@/src/core/ui/ScreenContainer';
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
  const theme = useTheme();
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
    <ScreenContainer>
      <View style={styles.header}>
        <Text variant="headlineMedium">{t('households.title')}</Text>
        <Text variant="bodyMedium" style={styles.subtitle}>
          {t('households.subtitle')}
        </Text>
      </View>

      {!isOnline ? (
        <Surface
          elevation={0}
          style={[styles.notice, { backgroundColor: theme.colors.secondaryContainer }]}
        >
          <Text variant="bodySmall" testID="offline-notice">
            {t('households.offlineNotice')}
          </Text>
        </Surface>
      ) : null}

      {households.length === 0 ? (
        <Surface elevation={1} style={[styles.empty, { backgroundColor: theme.colors.surface }]}>
          <Text variant="titleMedium">{t('households.emptyTitle')}</Text>
          <Text variant="bodyMedium" style={styles.subtitle}>
            {t('households.emptyBody')}
          </Text>
        </Surface>
      ) : (
        <View style={styles.list}>
          {households.map((household) => {
            const isActive = household.id === activeHouseholdId;
            return (
              <Pressable
                key={household.id}
                testID={`household-${household.id}`}
                accessibilityRole="button"
                onPress={() => onSelect(household.id)}
              >
                <Card
                  mode={isActive ? 'contained' : 'outlined'}
                  style={isActive ? { backgroundColor: theme.colors.primaryContainer } : undefined}
                >
                  <Card.Content style={styles.cardContent}>
                    <View style={styles.cardText}>
                      <Text variant="titleMedium">{household.name}</Text>
                      <Text variant="bodySmall">
                        {household.role === 'ADMIN'
                          ? t('households.roleAdmin')
                          : t('households.roleMember')}
                      </Text>
                      {isActive ? (
                        <Text variant="labelMedium" testID="active-household-badge">
                          {t('households.activeBadge')}
                        </Text>
                      ) : null}
                    </View>
                    <Text variant="labelLarge">{t('households.selectButton')}</Text>
                  </Card.Content>
                </Card>
              </Pressable>
            );
          })}
        </View>
      )}

      <Button
        testID="households-refresh"
        mode="text"
        onPress={() => refresh()}
        loading={refreshMutation.isPending}
        disabled={!isOnline || busy}
      >
        {refreshMutation.isPending ? t('households.refreshing') : t('households.refreshButton')}
      </Button>
      {refreshError ? (
        <HelperText type="error" visible testID="refresh-error">
          {t(refreshError)}
        </HelperText>
      ) : null}

      <Surface elevation={1} style={styles.form}>
        <Text variant="titleMedium">{t('households.createTitle')}</Text>
        <TextInput
          testID="create-household-name"
          mode="outlined"
          label={t('households.nameLabel')}
          placeholder={t('households.namePlaceholder')}
          value={createName}
          onChangeText={(value) => {
            setCreateName(value);
            setCreateError(null);
          }}
          error={Boolean(createError)}
        />
        {createError ? (
          <HelperText type="error" visible testID="create-household-error">
            {t(createError)}
          </HelperText>
        ) : null}
        <Button
          testID="create-household-submit"
          mode="contained"
          onPress={onCreate}
          loading={createMutation.isPending}
          disabled={!isOnline || busy}
        >
          {createMutation.isPending ? t('households.creating') : t('households.createButton')}
        </Button>
      </Surface>

      <Surface elevation={1} style={styles.form}>
        <Text variant="titleMedium">{t('households.joinTitle')}</Text>
        <TextInput
          testID="join-household-code"
          mode="outlined"
          label={t('households.codeLabel')}
          placeholder={t('households.codePlaceholder')}
          value={joinCode}
          onChangeText={(value) => {
            setJoinCode(value);
            setJoinError(null);
          }}
          autoCapitalize="characters"
          autoCorrect={false}
          error={Boolean(joinError)}
        />
        {joinError ? (
          <HelperText type="error" visible testID="join-household-error">
            {t(joinError)}
          </HelperText>
        ) : null}
        <Button
          testID="join-household-submit"
          mode="contained-tonal"
          onPress={onJoin}
          loading={joinMutation.isPending}
          disabled={!isOnline || busy}
        >
          {joinMutation.isPending ? t('households.joining') : t('households.joinButton')}
        </Button>
      </Surface>

      <Button
        testID="households-logout"
        mode="outlined"
        onPress={() => void onLogout()}
        loading={loggingOut}
        disabled={busy && !loggingOut}
      >
        {loggingOut ? t('home.loggingOut') : t('home.logout')}
      </Button>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: { gap: 8 },
  subtitle: { opacity: 0.75 },
  notice: { padding: 12, borderRadius: 12 },
  empty: { padding: 20, borderRadius: 16, gap: 8 },
  list: { gap: 12 },
  cardContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  cardText: { gap: 4, flexShrink: 1 },
  form: { padding: 16, borderRadius: 16, gap: 12 },
});
