import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppIconButton as IconButton } from '@/src/core/ui/AppIconButton';
import { useTranslation } from 'react-i18next';

import { AppCard } from '@/src/core/ui/AppCard';
import { AppScreen } from '@/src/core/ui/AppScreen';
import { AppText } from '@/src/core/ui/AppText';
import { Badge } from '@/src/core/ui/Badge';
import { HeroHeader } from '@/src/core/ui/HeroHeader';
import { EmptyState, ErrorState, LoadingState, NoticeBanner } from '@/src/core/ui/StateViews';
import { useAppTheme } from '@/src/core/ui/theme';
import { spacing } from '@/src/core/ui/tokens';
import {
  formatNormalizedPrice,
  formatPriceCents,
  formatPriceDay,
  priceBaseUnitLabel,
  priceComparisonRank,
  priceComparisonRankLabelKey,
  priceGroupLabelKey,
} from '@/src/features/prices/domain/format';
import { computePriceComparison, computePriceHistory } from '@/src/features/prices/domain/insights';
import { usePricesData } from './usePricesData';

function resolveParam(value: string | string[] | undefined): string | null {
  const candidate = Array.isArray(value) ? value[0] : value;
  return typeof candidate === 'string' && candidate.length > 0 ? candidate : null;
}

export function PriceDetailScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const theme = useAppTheme();
  const language = i18n.language ?? 'es';
  const params = useLocalSearchParams<{ productId?: string | string[] }>();
  const productId = resolveParam(params.productId);
  const data = usePricesData();
  const {
    activeHouseholdId,
    household,
    snapshot,
    snapshotError,
    loading,
    refreshing,
    pageError,
    isOnline,
    reload,
    refreshFromNetwork,
  } = data;

  const detail = useMemo(() => {
    if (!snapshot || !productId) {
      return { history: null, comparison: null, error: false };
    }
    try {
      return {
        history: computePriceHistory(snapshot, productId),
        comparison: computePriceComparison(snapshot, productId),
        error: false,
      };
    } catch {
      return { history: null, comparison: null, error: true };
    }
  }, [snapshot, productId]);

  if (!activeHouseholdId || !household) {
    return <Redirect href="/households" />;
  }

  const history = detail.history;
  const comparison = detail.comparison;
  const hasObservations = (history?.observations.length ?? 0) > 0;
  const showInitialLoading = loading && !hasObservations;

  const content = () => {
    if (snapshotError || detail.error) {
      return (
        <ErrorState
          testID="prices-detail-data-error"
          message={t('prices.errors.localData')}
          onRetry={reload}
          retryLabel={t('common.retry')}
          retryTestID="prices-detail-data-retry"
        />
      );
    }
    if (showInitialLoading) {
      return <LoadingState testID="prices-detail-loading" label={t('prices.loading')} />;
    }
    if (pageError && !hasObservations) {
      return (
        <ErrorState
          testID="prices-detail-error"
          message={t(pageError)}
          onRetry={() => void refreshFromNetwork(true)}
          retryLabel={t('common.retry')}
          retryTestID="prices-detail-retry"
        />
      );
    }
    if (!history || !comparison) {
      return (
        <EmptyState
          testID="prices-detail-not-found"
          title={t('prices.detail.notFoundTitle')}
          description={t('prices.detail.notFoundBody')}
        />
      );
    }
    if (!hasObservations) {
      return (
        <EmptyState
          testID="prices-detail-empty"
          title={t('prices.detail.emptyTitle')}
          description={t('prices.detail.emptyBody')}
        />
      );
    }

    return (
      <>
        {pageError ? (
          <ErrorState
            testID="prices-detail-error"
            message={t(pageError)}
            onRetry={() => void refreshFromNetwork(false)}
            retryLabel={t('common.retry')}
            retryTestID="prices-detail-retry"
          />
        ) : null}

        <AppText variant="sectionTitle" testID="prices-comparison-title">
          {t('prices.detail.comparisonTitle')}
        </AppText>
        <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
          {t('prices.detail.comparisonSubtitle')}
        </AppText>

        {comparison.groups.map((group) => (
          <View
            key={group.baseUnit}
            testID={`prices-comparison-group-${group.baseUnit}`}
            style={styles.group}
          >
            <AppText variant="sectionTitle" testID={`prices-comparison-heading-${group.baseUnit}`}>
              {t('prices.detail.baseUnitHeading', {
                unit: priceBaseUnitLabel(group.baseUnit, language),
              })}
            </AppText>
            {group.stores.map((store) => {
              const rank = priceComparisonRank(store.cheapest, group.stores.length);
              const storeTestID = `prices-comparison-store-${group.baseUnit}-${store.storeId}`;
              return (
                <AppCard key={store.storeId} testID={storeTestID} style={styles.storeCard}>
                  <View style={styles.storeHeader}>
                    <AppText variant="itemTitle" style={styles.flex} testID={`${storeTestID}-name`}>
                      {store.storeName}
                    </AppText>
                    <Badge
                      testID={`${storeTestID}-rank`}
                      labelTestID={`${storeTestID}-rank-label`}
                      label={t(priceComparisonRankLabelKey(rank))}
                      tone={rank === 'CHEAPEST' ? 'success' : 'neutral'}
                    />
                  </View>
                  <AppText variant="bodySecondary" testID={`${storeTestID}-latest`}>
                    {t('prices.detail.latest', {
                      price: formatNormalizedPrice(
                        store.latestNormalizedPriceScaled4,
                        group.baseUnit,
                        language,
                      ),
                    })}
                  </AppText>
                  <AppText
                    variant="bodySecondary"
                    color={theme.tokens.textMuted}
                    testID={`${storeTestID}-average`}
                  >
                    {t('prices.detail.average', {
                      price: formatNormalizedPrice(
                        store.averageNormalizedPriceScaled4,
                        group.baseUnit,
                        language,
                      ),
                    })}
                  </AppText>
                  <AppText
                    variant="bodySecondary"
                    color={theme.tokens.textMuted}
                    testID={`${storeTestID}-unit-price`}
                  >
                    {t('prices.detail.unitPrice', {
                      price: formatPriceCents(store.latestUnitPriceCents, language),
                    })}
                  </AppText>
                  <AppText
                    variant="bodySecondary"
                    color={theme.tokens.textMuted}
                    testID={`${storeTestID}-date`}
                  >
                    {t('prices.detail.lastDate', {
                      date: formatPriceDay(store.latestObservedOn, language),
                    })}
                  </AppText>
                  <AppText
                    variant="bodySecondary"
                    color={theme.tokens.textMuted}
                    testID={`${storeTestID}-count`}
                  >
                    {store.observationCount === 1
                      ? t('prices.detail.observationsOne')
                      : t('prices.detail.observationsMany', {
                          count: store.observationCount,
                        })}
                  </AppText>
                </AppCard>
              );
            })}
          </View>
        ))}

        <AppText variant="sectionTitle" testID="prices-history-title">
          {t('prices.detail.historyTitle')}
        </AppText>
        <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
          {t('prices.detail.historySubtitle')}
        </AppText>

        {history.observations.length === 0 ? (
          <AppText
            variant="bodySecondary"
            color={theme.tokens.textMuted}
            testID="prices-history-empty"
          >
            {t('prices.detail.historyEmpty')}
          </AppText>
        ) : (
          <View style={styles.historyList}>
            {history.observations.map((entry) => {
              const entryTestID = `prices-history-${entry.receiptLineId}`;
              return (
                <AppCard key={entry.receiptLineId} testID={entryTestID} style={styles.historyCard}>
                  <View style={styles.historyHeader}>
                    <AppText
                      variant="itemTitle"
                      style={styles.flex}
                      testID={`${entryTestID}-store`}
                    >
                      {entry.storeName}
                    </AppText>
                    <AppText
                      variant="bodySecondary"
                      color={theme.tokens.textMuted}
                      testID={`${entryTestID}-date`}
                    >
                      {formatPriceDay(entry.observedOn, language)}
                    </AppText>
                  </View>
                  <AppText testID={`${entryTestID}-normalized`}>
                    {formatNormalizedPrice(entry.normalizedPriceScaled4, entry.baseUnit, language)}
                  </AppText>
                  <AppText
                    variant="bodySecondary"
                    color={theme.tokens.textMuted}
                    testID={`${entryTestID}-unit-price`}
                  >
                    {t('prices.detail.unitPrice', {
                      price: formatPriceCents(entry.unitPriceCents, language),
                    })}
                  </AppText>
                </AppCard>
              );
            })}
          </View>
        )}
      </>
    );
  };

  return (
    <AppScreen
      testID="prices-detail-scroll"
      refreshing={refreshing}
      onRefresh={() => void refreshFromNetwork(false)}
      header={
        <HeroHeader
          title={history?.productName ?? t('prices.detail.title')}
          subtitle={history ? t(priceGroupLabelKey(history.foodGroup)) : undefined}
          actions={
            <IconButton
              testID="prices-detail-back"
              icon="arrow-left"
              iconColor={theme.tokens.onPrimary}
              accessibilityLabel={t('prices.back')}
              onPress={() => router.back()}
            />
          }
        >
          {!isOnline ? (
            <NoticeBanner
              tone="info"
              testID="prices-detail-offline-notice"
              message={t('prices.offlineNotice')}
            />
          ) : null}
        </HeroHeader>
      }
    >
      {content()}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  group: { gap: spacing.xs },
  storeCard: { gap: spacing.xxs },
  storeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  historyList: { gap: spacing.sm },
  historyCard: { gap: spacing.xxs },
  historyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
});
