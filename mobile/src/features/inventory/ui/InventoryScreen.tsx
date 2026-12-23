import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Card, Surface, Text, TextInput, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';

import { useIsOnline } from '@/src/core/network/useIsOnline';
import { ScreenContainer } from '@/src/core/ui/ScreenContainer';
import { useSessionStore } from '@/src/features/auth/data/sessionStore';
import { listCachedHouseholds } from '@/src/features/household/data/householdRepository';
import {
  deriveSyncIndicatorStatus,
  useSyncRuntimeStore,
} from '@/src/features/inventory/data/sync/syncStateStore';
import { describeExpiry } from '@/src/features/inventory/domain/expiry/expiry';
import {
  locationLabelKey,
  stateLabelKey,
  unitLabelKey,
} from '@/src/features/inventory/domain/labels';
import { formatMilliToQuantity } from '@/src/features/inventory/domain/quantity';
import { listVisibleItems } from '@/src/features/inventory/domain/queries';
import { LOCATIONS } from '@/src/features/inventory/domain/types';
import { SyncIndicator } from '@/src/features/inventory/ui/SyncIndicator';
import { expiryBadgeText } from '@/src/features/inventory/ui/expiryLabels';
import { useInventoryUiStore } from '@/src/features/inventory/ui/inventoryUiStore';
import {
  getAppDatabase,
  getInventoryStore,
  getSyncScheduler,
  inventoryContext,
} from '@/src/services';

export default function InventoryScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const theme = useTheme();
  const isOnline = useIsOnline();

  const activeHouseholdId = useSessionStore((state) => state.activeHouseholdId);
  const logout = useSessionStore((state) => state.logout);
  const location = useInventoryUiStore((state) => state.location);
  const setLocation = useInventoryUiStore((state) => state.setLocation);
  const runtime = useSyncRuntimeStore((state) =>
    activeHouseholdId ? state.households[activeHouseholdId] : undefined,
  );
  const runtimeVersion = runtime?.version ?? 0;

  const [query, setQuery] = useState('');
  const [refreshToken, setRefreshToken] = useState(0);
  const [loggingOut, setLoggingOut] = useState(false);

  // Al volver de una pantalla de alta/edición se recarga desde SQLite (sin red).
  const reload = useCallback(() => {
    setRefreshToken((value) => value + 1);
  }, []);
  useFocusEffect(reload);

  const household = useMemo(() => {
    if (!activeHouseholdId) {
      return null;
    }
    void refreshToken;
    return (
      listCachedHouseholds(getAppDatabase()).find((item) => item.id === activeHouseholdId) ?? null
    );
  }, [activeHouseholdId, refreshToken]);

  const items = useMemo(() => {
    if (!activeHouseholdId) {
      return [];
    }
    void refreshToken;
    void runtimeVersion;
    return listVisibleItems(getInventoryStore(), activeHouseholdId, location, query);
  }, [activeHouseholdId, location, query, refreshToken, runtimeVersion]);

  const counts = useMemo(() => {
    if (!activeHouseholdId) {
      return { pending: 0, rejected: 0 };
    }
    void refreshToken;
    void runtimeVersion;
    const store = getInventoryStore();
    return {
      pending: store.countPendingChanges(activeHouseholdId),
      rejected: store.countRejectedChanges(activeHouseholdId),
    };
  }, [activeHouseholdId, refreshToken, runtimeVersion]);

  if (!activeHouseholdId || !household) {
    return <Redirect href="/households" />;
  }

  const phase = runtime?.phase ?? 'idle';
  const syncStatus = deriveSyncIndicatorStatus({
    phase,
    pendingCount: counts.pending,
    isOnline,
  });
  const showRejectedNotice = runtime?.rejectionNotice === true || counts.rejected > 0;

  const onRefresh = () => {
    void getSyncScheduler().triggerNow(activeHouseholdId);
  };

  const onLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
    } catch {
      // La sesión local se limpia aunque falle la revocación en el servidor.
    } finally {
      setLoggingOut(false);
    }
  };

  const trimmedQuery = query.trim();
  const nowIso = inventoryContext.now();

  return (
    <ScreenContainer
      testID="inventory-scroll"
      refreshing={phase === 'syncing'}
      onRefresh={onRefresh}
    >
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <View style={styles.headerText}>
            <Text variant="labelMedium">{t('inventory.householdLabel')}</Text>
            <Text variant="headlineSmall" testID="inventory-household-name">
              {household.name}
            </Text>
          </View>
          <Button
            testID="inventory-change-household"
            compact
            mode="text"
            onPress={() => router.push('/households')}
            disabled={loggingOut}
          >
            {t('home.changeHousehold')}
          </Button>
        </View>
        <SyncIndicator status={syncStatus} pendingCount={counts.pending} />
        {showRejectedNotice ? (
          <Surface
            elevation={0}
            style={[styles.notice, { backgroundColor: theme.colors.errorContainer }]}
          >
            <Text variant="bodySmall" testID="sync-rejected-notice">
              {t('inventory.sync.rejectedNotice')}
            </Text>
          </Surface>
        ) : null}
      </View>

      <View style={styles.actionsRow}>
        <View style={styles.actionButtons}>
          <Button
            testID="inventory-products"
            mode="outlined"
            onPress={() => router.push('/products')}
            disabled={loggingOut}
          >
            {t('inventory.productsButton')}
          </Button>
          <Button
            testID="inventory-shopping"
            mode="outlined"
            onPress={() => router.push('/shopping')}
            disabled={loggingOut}
          >
            {t('inventory.shoppingButton')}
          </Button>
          <Button
            testID="inventory-notifications"
            mode="outlined"
            onPress={() => router.push('/notifications')}
            disabled={loggingOut}
          >
            {t('inventory.notificationsButton')}
          </Button>
        </View>
        <Button
          testID="inventory-logout"
          mode="text"
          onPress={() => void onLogout()}
          loading={loggingOut}
          disabled={loggingOut}
        >
          {loggingOut ? t('home.loggingOut') : t('home.logout')}
        </Button>
      </View>

      <View style={styles.tabs} accessibilityRole="tablist">
        {LOCATIONS.map((entry) => {
          const selected = entry === location;
          return (
            <Pressable
              key={entry}
              testID={`inventory-tab-${entry}`}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => setLocation(entry)}
              style={[
                styles.tab,
                {
                  backgroundColor: selected ? theme.colors.primaryContainer : 'transparent',
                  borderColor: selected ? theme.colors.primary : theme.colors.outlineVariant,
                },
              ]}
            >
              <Text
                variant="labelLarge"
                style={{
                  color: selected ? theme.colors.onPrimaryContainer : theme.colors.onSurface,
                }}
              >
                {t(locationLabelKey(entry))}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <TextInput
        testID="inventory-search"
        mode="outlined"
        label={t('inventory.searchLabel')}
        placeholder={t('inventory.searchPlaceholder')}
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
      />

      <Button
        testID="inventory-add-item"
        mode="contained"
        icon="plus"
        onPress={() => router.push('/item/new')}
      >
        {t('inventory.addItem')}
      </Button>
      <Button
        testID="inventory-scan"
        mode="outlined"
        icon="barcode-scan"
        onPress={() => router.push('/scan')}
      >
        {t('inventory.scanButton')}
      </Button>

      {items.length === 0 ? (
        <Surface elevation={1} style={styles.empty} testID="inventory-empty">
          <Text variant="titleMedium">
            {trimmedQuery.length > 0 ? t('inventory.emptySearchTitle') : t('inventory.emptyTitle')}
          </Text>
          <Text variant="bodyMedium" style={styles.subtitle}>
            {trimmedQuery.length > 0 ? t('inventory.emptySearchBody') : t('inventory.emptyBody')}
          </Text>
        </Surface>
      ) : (
        <View style={styles.list}>
          {items.map(({ item, productName }) => {
            const title = productName ?? item.recipeRef ?? t('inventory.preparedDish');
            const quantityText = `${formatMilliToQuantity(item.quantityMilli)} ${t(
              unitLabelKey(item.unit),
            )}`;
            const status = describeExpiry(item.expiresOn, nowIso, household.timezone);
            const expiryLabel = expiryBadgeText(t, status);
            return (
              <Pressable
                key={item.id}
                testID={`inventory-item-${item.id}`}
                accessibilityRole="button"
                onPress={() => router.push(`/item/${item.id}`)}
              >
                <Card mode="outlined">
                  <Card.Content style={styles.cardContent}>
                    <View style={styles.cardMain}>
                      <Text variant="titleMedium">{title}</Text>
                      <Text variant="bodyMedium">
                        {quantityText} · {t(stateLabelKey(item.state))}
                      </Text>
                      {item.kind === 'PREPARED_DISH' && item.portions !== null ? (
                        <Text variant="bodySmall" style={styles.subtitle}>
                          {t('inventory.portionsShort', { count: item.portions })}
                        </Text>
                      ) : null}
                    </View>
                    <Text variant="bodySmall" style={styles.expiry}>
                      {item.expiresOn
                        ? t('inventory.expiresOn', { date: item.expiresOn })
                        : t('inventory.noExpiry')}
                    </Text>
                    {expiryLabel ? (
                      <Text
                        testID={`expiry-badge-${item.id}`}
                        variant="labelMedium"
                        style={
                          status.kind === 'expired' ? { color: theme.colors.error } : undefined
                        }
                      >
                        {expiryLabel}
                      </Text>
                    ) : null}
                  </Card.Content>
                </Card>
              </Pressable>
            );
          })}
        </View>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: { gap: 8 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerText: { flexShrink: 1, gap: 2 },
  notice: { padding: 10, borderRadius: 12 },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  actionButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    flexShrink: 1,
  },
  tabs: { flexDirection: 'row', gap: 8 },
  tab: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  subtitle: { opacity: 0.75 },
  empty: { padding: 20, borderRadius: 16, gap: 8 },
  list: { gap: 12 },
  cardContent: { gap: 6 },
  cardMain: { gap: 2 },
  expiry: { opacity: 0.8 },
});
