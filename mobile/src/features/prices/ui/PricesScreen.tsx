import { Redirect, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppIconButton as IconButton } from '@/src/core/ui/AppIconButton';
import { useTranslation } from 'react-i18next';

import { AppCard } from '@/src/core/ui/AppCard';
import { AppScreen } from '@/src/core/ui/AppScreen';
import { AppText } from '@/src/core/ui/AppText';
import { Badge } from '@/src/core/ui/Badge';
import { FormField } from '@/src/core/ui/FormField';
import { HeroHeader } from '@/src/core/ui/HeroHeader';
import { ListRow } from '@/src/core/ui/ListRow';
import { PillButton } from '@/src/core/ui/PillButton';
import { EmptyState, ErrorState, LoadingState, NoticeBanner } from '@/src/core/ui/StateViews';
import { useAppTheme } from '@/src/core/ui/theme';
import { radii, spacing } from '@/src/core/ui/tokens';
import { localMonthOfInstant, shiftPriceMonth } from '@/src/features/prices/domain/calendar';
import {
  formatNormalizedPrice,
  formatPriceCents,
  formatPriceDay,
  formatPriceMonth,
  priceGroupLabelKey,
} from '@/src/features/prices/domain/format';
import {
  computeMonthlySpending,
  filterPricedProducts,
  listPricedProducts,
} from '@/src/features/prices/domain/insights';
import { inventoryContext } from '@/src/services';
import { usePricesData } from './usePricesData';

interface SpendingBarRowProps {
  label: string;
  amountCents: number;
  totalCents: number;
  maxCents: number;
  color: string;
  language: string;
  testID: string;
  barTestID: string;
}

function SpendingBarRow({
  label,
  amountCents,
  totalCents,
  maxCents,
  color,
  language,
  testID,
  barTestID,
}: SpendingBarRowProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const share = totalCents > 0 ? Math.round((amountCents / totalCents) * 100) : 0;
  const widthPercent = maxCents > 0 ? Math.round((amountCents / maxCents) * 100) : 0;
  const amountText = formatPriceCents(amountCents, language);
  const accessibilityLabel = t('prices.spending.barAccessibility', {
    label,
    amount: amountText,
    percent: share,
  });

  return (
    <View testID={testID} style={styles.barRow}>
      <View style={styles.barHeader}>
        <AppText variant="itemTitle" style={styles.flex} testID={`${testID}-label`}>
          {label}
        </AppText>
        <AppText variant="bodySecondary" testID={`${testID}-amount`}>
          {amountText}
        </AppText>
      </View>
      <View
        testID={barTestID}
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={accessibilityLabel}
        accessibilityValue={{ min: 0, max: 100, now: share }}
        style={[styles.barTrack, { backgroundColor: theme.tokens.primarySoft }]}
      >
        <View
          style={[
            styles.barFill,
            {
              width: `${widthPercent}%`,
              backgroundColor: color,
            },
          ]}
        />
      </View>
    </View>
  );
}

export function PricesScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const theme = useAppTheme();
  const language = i18n.language ?? 'es';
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

  const [query, setQuery] = useState('');
  const [selection, setSelection] = useState<{
    householdId: string | null;
    month: string | null;
  }>(() => ({ householdId: activeHouseholdId, month: null }));

  const now = inventoryContext.now();

  const pricedProducts = useMemo(() => (snapshot ? listPricedProducts(snapshot) : []), [snapshot]);
  const filteredProducts = useMemo(
    () => filterPricedProducts(pricedProducts, query),
    [pricedProducts, query],
  );

  const timeZone = snapshot?.timezone ?? household?.timezone ?? 'UTC';
  const currentMonth = useMemo(() => {
    try {
      return localMonthOfInstant(now, timeZone);
    } catch {
      return localMonthOfInstant(now, 'UTC');
    }
  }, [now, timeZone]);
  const selectionIsCurrent = selection.householdId === activeHouseholdId;
  const selectedMonth = selectionIsCurrent ? selection.month : null;
  const effectiveMonth = selectedMonth ?? currentMonth;

  const computed = useMemo(() => {
    if (!snapshot) {
      return { spending: null, error: false };
    }
    try {
      return {
        spending: computeMonthlySpending(snapshot, {
          month: effectiveMonth,
          now,
        }),
        error: false,
      };
    } catch {
      return { spending: null, error: true };
    }
  }, [snapshot, effectiveMonth, now]);

  if (!activeHouseholdId || !household) {
    return <Redirect href="/households" />;
  }

  const hasConfirmedData = pricedProducts.length > 0;
  const showInitialLoading = loading && !hasConfirmedData;

  const updateMonth = (nextMonth: string) => {
    setSelection({
      householdId: activeHouseholdId,
      month: nextMonth === currentMonth ? null : nextMonth,
    });
  };

  const spending = computed.spending;
  const maxStoreCents = spending
    ? spending.byStore.reduce((max, entry) => Math.max(max, entry.totalCents), 0)
    : 0;
  const maxGroupCents = spending
    ? spending.byGroup.reduce((max, entry) => Math.max(max, entry.totalCents), 0)
    : 0;

  const content = () => {
    if (snapshotError || computed.error) {
      return (
        <ErrorState
          testID="prices-data-error"
          message={t('prices.errors.localData')}
          onRetry={reload}
          retryLabel={t('common.retry')}
          retryTestID="prices-data-retry"
        />
      );
    }
    if (showInitialLoading) {
      return <LoadingState testID="prices-loading" label={t('prices.loading')} />;
    }
    if (pageError && !hasConfirmedData) {
      return (
        <ErrorState
          testID="prices-error"
          message={t(pageError)}
          onRetry={() => void refreshFromNetwork(true)}
          retryLabel={t('common.retry')}
          retryTestID="prices-retry"
        />
      );
    }
    if (!snapshot || !spending) {
      return null;
    }

    return (
      <>
        {pageError ? (
          <ErrorState
            testID="prices-error"
            message={t(pageError)}
            onRetry={() => void refreshFromNetwork(false)}
            retryLabel={t('common.retry')}
            retryTestID="prices-retry"
          />
        ) : null}

        <AppCard testID="prices-spending-card" style={styles.spendingCard}>
          <AppText variant="sectionTitle">{t('prices.spending.title')}</AppText>
          <View style={styles.monthNav}>
            <PillButton
              testID="prices-prev-month"
              variant="tonal"
              compact
              onPress={() => updateMonth(shiftPriceMonth(effectiveMonth, -1))}
              style={styles.monthButton}
            >
              {t('prices.spending.previousMonth')}
            </PillButton>
            <AppText variant="itemTitle" testID="prices-month-label" style={styles.monthLabel}>
              {formatPriceMonth(spending.month, language)}
            </AppText>
            <PillButton
              testID="prices-next-month"
              variant="tonal"
              compact
              disabled={effectiveMonth >= currentMonth}
              onPress={() => updateMonth(shiftPriceMonth(effectiveMonth, 1))}
              style={styles.monthButton}
            >
              {t('prices.spending.nextMonth')}
            </PillButton>
          </View>

          <View style={styles.totalBlock}>
            <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
              {t('prices.spending.totalLabel')}
            </AppText>
            <AppText variant="dataLarge" testID="prices-total">
              {formatPriceCents(spending.totalCents, language)}
            </AppText>
            <AppText
              variant="bodySecondary"
              color={theme.tokens.textMuted}
              testID="prices-line-count"
            >
              {spending.lineCount === 1
                ? t('prices.spending.confirmedLinesOne')
                : t('prices.spending.confirmedLinesMany', { count: spending.lineCount })}
            </AppText>
          </View>

          {spending.lineCount === 0 ? (
            <EmptyState
              testID="prices-month-empty"
              title={t('prices.spending.emptyTitle')}
              description={t('prices.spending.emptyBody')}
            />
          ) : (
            <>
              <View style={styles.breakdown}>
                <AppText variant="sectionTitle">{t('prices.spending.byStore')}</AppText>
                {spending.byStore.map((entry) => (
                  <SpendingBarRow
                    key={entry.storeId}
                    testID={`prices-store-${entry.storeId}`}
                    barTestID={`prices-store-bar-${entry.storeId}`}
                    label={entry.storeName}
                    amountCents={entry.totalCents}
                    totalCents={spending.totalCents}
                    maxCents={maxStoreCents}
                    color={theme.tokens.primaryText}
                    language={language}
                  />
                ))}
              </View>
              <View style={styles.breakdown}>
                <AppText variant="sectionTitle">{t('prices.spending.byGroup')}</AppText>
                {spending.byGroup.map((entry) => (
                  <SpendingBarRow
                    key={entry.group}
                    testID={`prices-group-${entry.group}`}
                    barTestID={`prices-group-bar-${entry.group}`}
                    label={t(priceGroupLabelKey(entry.group))}
                    amountCents={entry.totalCents}
                    totalCents={spending.totalCents}
                    maxCents={maxGroupCents}
                    color={theme.tokens.accent}
                    language={language}
                  />
                ))}
              </View>
            </>
          )}

          <NoticeBanner
            tone="info"
            testID="prices-spending-note"
            message={t('prices.spending.spendingNote')}
          />
        </AppCard>

        <AppText variant="sectionTitle" testID="prices-products-title">
          {t('prices.products.title')}
        </AppText>
        <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
          {t('prices.products.subtitle')}
        </AppText>

        {pricedProducts.length === 0 ? (
          <EmptyState
            testID="prices-empty"
            title={t('prices.products.emptyTitle')}
            description={t('prices.products.emptyBody')}
          />
        ) : (
          <>
            <FormField
              testID="prices-search"
              label={t('prices.products.searchLabel')}
              placeholder={t('prices.products.searchPlaceholder')}
              value={query}
              onChangeText={setQuery}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {filteredProducts.length === 0 ? (
              <EmptyState
                testID="prices-products-empty-search"
                title={t('prices.products.emptySearch')}
              />
            ) : (
              <View style={styles.productList}>
                {filteredProducts.map((product) => {
                  const groupLabel = t(priceGroupLabelKey(product.foodGroup));
                  const meta = t('prices.products.productMeta', {
                    price: formatNormalizedPrice(
                      product.latestNormalizedPriceScaled4,
                      product.latestBaseUnit,
                      language,
                    ),
                    date: formatPriceDay(product.latestObservedOn, language),
                  });
                  return (
                    <ListRow
                      key={product.productId}
                      testID={`prices-product-${product.productId}`}
                      titleTestID={`prices-product-name-${product.productId}`}
                      subtitleTestID={`prices-product-meta-${product.productId}`}
                      title={product.productName}
                      subtitle={meta}
                      details={<Badge label={groupLabel} tone="neutral" />}
                      accessibilityLabel={t('prices.products.productAccessibility', {
                        name: product.productName,
                        group: groupLabel,
                        meta,
                      })}
                      onPress={() => router.push(`/prices/${product.productId}`)}
                      right={
                        <AppText variant="dataLarge" color={theme.tokens.textMuted}>
                          ›
                        </AppText>
                      }
                    />
                  );
                })}
              </View>
            )}
          </>
        )}
      </>
    );
  };

  return (
    <AppScreen
      testID="prices-scroll"
      refreshing={refreshing}
      onRefresh={() => void refreshFromNetwork(false)}
      header={
        <HeroHeader
          title={t('prices.title')}
          subtitle={t('prices.subtitle', { household: household.name })}
          actions={
            <IconButton
              testID="prices-back"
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
              testID="prices-offline-notice"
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
  spendingCard: { gap: spacing.sm },
  monthNav: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.xs,
  },
  monthButton: { flex: 1, minWidth: 110 },
  monthLabel: { flexBasis: '100%', textAlign: 'center' },
  totalBlock: { gap: 2 },
  breakdown: { gap: spacing.xs },
  barRow: { gap: spacing.xxs },
  barHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  barTrack: {
    height: 10,
    borderRadius: radii.badge,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: radii.badge,
  },
  productList: { gap: spacing.sm },
});
