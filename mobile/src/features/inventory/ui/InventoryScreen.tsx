import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useIsOnline } from '@/src/core/network/useIsOnline';
import { AppBottomNav } from '@/src/core/ui/AppBottomNav';
import { AppIconButton } from '@/src/core/ui/AppIconButton';
import { AppScreen } from '@/src/core/ui/AppScreen';
import { AppText } from '@/src/core/ui/AppText';
import { Badge, type BadgeTone } from '@/src/core/ui/Badge';
import { FormField } from '@/src/core/ui/FormField';
import { HeroHeader } from '@/src/core/ui/HeroHeader';
import { ListRow } from '@/src/core/ui/ListRow';
import { PillButton } from '@/src/core/ui/PillButton';
import { SelectablePill } from '@/src/core/ui/SelectablePill';
import { EmptyState, NoticeBanner } from '@/src/core/ui/StateViews';
import { useAppTheme } from '@/src/core/ui/theme';
import { spacing } from '@/src/core/ui/tokens';
import { useSessionStore } from '@/src/features/auth/data/sessionStore';
import { listCachedHouseholds } from '@/src/features/household/data/householdRepository';
import {
  deriveSyncIndicatorStatus,
  useSyncRuntimeStore,
} from '@/src/features/inventory/data/sync/syncStateStore';
import { describeExpiry, type ExpiryStatus } from '@/src/features/inventory/domain/expiry/expiry';
import {
  locationLabelKey,
  stateLabelKey,
  unitLabelKey,
} from '@/src/features/inventory/domain/labels';
import { formatMilliToQuantity } from '@/src/features/inventory/domain/quantity';
import { listVisibleItems, type InventoryListItem } from '@/src/features/inventory/domain/queries';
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

function isSoonStatus(status: ExpiryStatus): boolean {
  return (
    status.kind === 'expired' ||
    status.kind === 'today' ||
    (status.kind === 'in_days' && status.days <= 3)
  );
}

function expiryTone(status: ExpiryStatus): BadgeTone {
  if (status.kind === 'expired' || status.kind === 'today') {
    return 'danger';
  }
  if (status.kind === 'in_days' && status.days <= 3) {
    return 'warning';
  }
  return 'success';
}

export default function InventoryScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const theme = useAppTheme();
  const isOnline = useIsOnline();

  const activeHouseholdId = useSessionStore((state) => state.activeHouseholdId);
  const location = useInventoryUiStore((state) => state.location);
  const setLocation = useInventoryUiStore((state) => state.setLocation);
  const runtime = useSyncRuntimeStore((state) =>
    activeHouseholdId ? state.households[activeHouseholdId] : undefined,
  );
  const runtimeVersion = runtime?.version ?? 0;

  const [query, setQuery] = useState('');
  const [refreshToken, setRefreshToken] = useState(0);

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

  const nowIso = inventoryContext.now();
  const store = getInventoryStore();
  const allItems = LOCATIONS.flatMap((entry) =>
    listVisibleItems(store, activeHouseholdId, entry, ''),
  );
  const expiringSoonCount = allItems.filter(({ item }) =>
    isSoonStatus(describeExpiry(item.expiresOn, nowIso, household.timezone)),
  ).length;
  const expiringText =
    expiringSoonCount === 0
      ? t('inventory.headerAllGood')
      : expiringSoonCount === 1
        ? t('inventory.headerExpiringOne')
        : t('inventory.headerExpiringMany', { count: expiringSoonCount });

  const priorityItems: InventoryListItem[] = [];
  const regularItems: InventoryListItem[] = [];
  for (const entry of items) {
    const status = describeExpiry(entry.item.expiresOn, nowIso, household.timezone);
    if (isSoonStatus(status)) {
      priorityItems.push(entry);
    } else {
      regularItems.push(entry);
    }
  }

  const phase = runtime?.phase ?? 'idle';
  const syncStatus = deriveSyncIndicatorStatus({
    phase,
    pendingCount: counts.pending,
    isOnline,
  });
  const showRejectedNotice = runtime?.rejectionNotice === true || counts.rejected > 0;
  const trimmedQuery = query.trim();

  const onRefresh = () => {
    void getSyncScheduler().triggerNow(activeHouseholdId);
  };

  const renderItems = (list: InventoryListItem[]) =>
    list.map(({ item, productName }) => {
      const title = productName ?? item.recipeRef ?? t('inventory.preparedDish');
      const quantityText = `${formatMilliToQuantity(item.quantityMilli)} ${t(
        unitLabelKey(item.unit),
      )}`;
      const status = describeExpiry(item.expiresOn, nowIso, household.timezone);
      const expiryLabel = expiryBadgeText(t, status);
      return (
        <ListRow
          key={item.id}
          testID={`inventory-item-${item.id}`}
          title={title}
          subtitle={`${quantityText} · ${t(stateLabelKey(item.state))}`}
          details={
            <View style={styles.itemDetails}>
              {item.kind === 'PREPARED_DISH' && item.portions !== null ? (
                <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
                  {t('inventory.portionsShort', { count: item.portions })}
                </AppText>
              ) : null}
              <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
                {item.expiresOn
                  ? t('inventory.expiresOn', { date: item.expiresOn })
                  : t('inventory.noExpiry')}
              </AppText>
            </View>
          }
          right={
            expiryLabel ? (
              <Badge
                label={expiryLabel}
                tone={expiryTone(status)}
                labelTestID={`expiry-badge-${item.id}`}
              />
            ) : null
          }
          onPress={() => router.push(`/item/${item.id}`)}
        />
      );
    });

  return (
    <AppScreen
      testID="inventory-scroll"
      refreshing={phase === 'syncing'}
      onRefresh={onRefresh}
      bottomNav={<AppBottomNav active="inventory" />}
      header={
        <HeroHeader
          title={t('inventory.title')}
          actionsBelow
          actions={
            <>
              <AppIconButton
                testID="inventory-change-household"
                icon="home-switch-outline"
                iconColor={theme.tokens.onPrimary}
                accessibilityLabel={t('home.changeHousehold')}
                onPress={() => router.push('/households')}
              />
              <AppIconButton
                testID="inventory-receipts"
                icon="receipt-text-outline"
                iconColor={theme.tokens.onPrimary}
                accessibilityLabel={t('inventory.receiptsButton')}
                onPress={() => router.push('/receipts')}
              />
              <AppIconButton
                testID="inventory-stats"
                icon="chart-bar"
                iconColor={theme.tokens.onPrimary}
                accessibilityLabel={t('inventory.statsButton')}
                onPress={() => router.push('/stats')}
              />
              <AppIconButton
                testID="inventory-products"
                icon="package-variant-closed"
                iconColor={theme.tokens.onPrimary}
                accessibilityLabel={t('inventory.productsButton')}
                onPress={() => router.push('/products')}
              />
              <AppIconButton
                testID="inventory-notifications"
                icon="bell-outline"
                iconColor={theme.tokens.onPrimary}
                accessibilityLabel={t('inventory.notificationsButton')}
                onPress={() => router.push('/notifications')}
              />
            </>
          }
        >
          <View style={styles.subtitleRow}>
            <AppText
              variant="subtitle"
              color={theme.tokens.headerSubtitle}
              testID="inventory-household-name"
            >
              {household.name}
            </AppText>
            <AppText
              variant="subtitle"
              color={theme.tokens.headerSubtitle}
              testID="inventory-header-expiring"
            >
              {` · ${expiringText}`}
            </AppText>
          </View>
          <SyncIndicator status={syncStatus} pendingCount={counts.pending} />
        </HeroHeader>
      }
      dock={
        <View style={styles.dockRow}>
          <PillButton
            variant="accent"
            testID="inventory-scan"
            icon="barcode-scan"
            style={styles.dockButton}
            onPress={() => router.push('/scan')}
          >
            {t('inventory.scanButton')}
          </PillButton>
          <PillButton
            variant="tonal"
            testID="inventory-add-item"
            style={styles.dockButton}
            onPress={() => router.push('/item/new')}
          >
            {t('inventory.addManually')}
          </PillButton>
        </View>
      }
    >
      {showRejectedNotice ? (
        <NoticeBanner
          tone="danger"
          message={t('inventory.sync.rejectedNotice')}
          testID="sync-rejected-notice"
        />
      ) : null}

      <View style={styles.tabs} accessibilityRole="tablist">
        {LOCATIONS.map((entry) => {
          const selected = entry === location;
          return (
            <SelectablePill
              key={entry}
              testID={`inventory-tab-${entry}`}
              label={t(locationLabelKey(entry))}
              selected={selected}
              onPress={() => setLocation(entry)}
              style={styles.tab}
            />
          );
        })}
      </View>

      <FormField
        testID="inventory-search"
        label={t('inventory.searchLabel')}
        placeholder={t('inventory.searchPlaceholder')}
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
      />

      {items.length === 0 ? (
        <EmptyState
          testID="inventory-empty"
          title={
            trimmedQuery.length > 0 ? t('inventory.emptySearchTitle') : t('inventory.emptyTitle')
          }
          description={
            trimmedQuery.length > 0 ? t('inventory.emptySearchBody') : t('inventory.emptyBody')
          }
        />
      ) : (
        <>
          {priorityItems.length > 0 ? (
            <View style={styles.section}>
              <AppText variant="sectionTitle">{t('inventory.sectionEatFirst')}</AppText>
              <View style={styles.list}>{renderItems(priorityItems)}</View>
            </View>
          ) : null}
          {regularItems.length > 0 ? (
            <View style={styles.section}>
              <AppText variant="sectionTitle">{t('inventory.sectionAllGood')}</AppText>
              <View style={styles.list}>{renderItems(regularItems)}</View>
            </View>
          ) : null}
        </>
      )}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  subtitleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
  },
  tabs: { flexDirection: 'row', gap: spacing.xs },
  tab: { flex: 1, paddingHorizontal: 6 },
  itemDetails: { gap: 2 },
  section: { gap: spacing.xs },
  list: { gap: spacing.sm },
  dockRow: { flexDirection: 'row', gap: spacing.sm },
  dockButton: { flex: 1 },
});
