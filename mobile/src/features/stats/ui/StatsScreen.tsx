import { Redirect, useRouter } from 'expo-router';
import type { TFunction } from 'i18next';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppCard } from '@/src/core/ui/AppCard';
import { AppIconButton } from '@/src/core/ui/AppIconButton';
import { AppScreen } from '@/src/core/ui/AppScreen';
import { AppText } from '@/src/core/ui/AppText';
import { HeroHeader } from '@/src/core/ui/HeroHeader';
import { ListRow } from '@/src/core/ui/ListRow';
import { PillButton } from '@/src/core/ui/PillButton';
import { EmptyState, ErrorState, LoadingState, NoticeBanner } from '@/src/core/ui/StateViews';
import { useAppTheme } from '@/src/core/ui/theme';
import { radii, spacing } from '@/src/core/ui/tokens';
import { unitLabelKey } from '@/src/features/inventory/domain/labels';
import { localMonthOfInstant, shiftPriceMonth } from '@/src/features/prices/domain/calendar';
import { formatPriceCents, formatPriceMonth } from '@/src/features/prices/domain/format';
import { computeWasteStats } from '../domain/calculator';
import { formatStatsQuantity, formatWasteRatePercent, statsGroupLabelKey } from '../domain/format';
import type { WasteGroupBreakdown, WasteStatsGroup, WasteTopDiscarded } from '../domain/types';
import { inventoryContext } from '@/src/services';
import { useStatsData } from './useStatsData';

interface StatLineProps {
  label: string;
  value: string;
  labelTestID?: string;
  valueTestID?: string;
}

function StatLine({ label, value, labelTestID, valueTestID }: StatLineProps) {
  const theme = useAppTheme();
  return (
    <View style={styles.statLine}>
      <AppText
        variant="bodySecondary"
        color={theme.tokens.textMuted}
        style={styles.flex}
        testID={labelTestID}
      >
        {label}
      </AppText>
      <AppText variant="itemTitle" testID={valueTestID}>
        {value}
      </AppText>
    </View>
  );
}

interface GroupRowProps {
  entry: WasteGroupBreakdown;
  language: string;
  totalValueCents: number;
  maxValueCents: number;
}

function GroupRow({ entry, language, totalValueCents, maxValueCents }: GroupRowProps) {
  const { t } = useTranslation();
  const theme = useAppTheme();
  const label = t(statsGroupLabelKey(entry.group));
  const consumedValue = formatPriceCents(entry.consumedValueCents, language);
  const discardedValue = formatPriceCents(entry.discardedValueCents, language);
  const groupValueCents = entry.consumedValueCents + entry.discardedValueCents;
  const share = totalValueCents > 0 ? Math.round((groupValueCents / totalValueCents) * 100) : 0;
  const widthPercent = maxValueCents > 0 ? Math.round((groupValueCents / maxValueCents) * 100) : 0;
  const accessibleLabel = t('stats.groups.barAccessibility', {
    group: label,
    consumedMovements: entry.consumedMovements,
    consumedValue,
    discardedMovements: entry.discardedMovements,
    discardedValue,
  });

  return (
    <View testID={`stats-group-${entry.group}`} style={styles.groupRow}>
      <AppText variant="itemTitle" testID={`stats-group-${entry.group}-label`}>
        {label}
      </AppText>
      <AppText
        variant="bodySecondary"
        color={theme.tokens.textMuted}
        testID={`stats-group-${entry.group}-consumed`}
      >
        {t('stats.groups.consumed', {
          count: entry.consumedMovements,
          value: consumedValue,
        })}
      </AppText>
      <AppText
        variant="bodySecondary"
        color={theme.tokens.textMuted}
        testID={`stats-group-${entry.group}-discarded`}
      >
        {t('stats.groups.discarded', {
          count: entry.discardedMovements,
          value: discardedValue,
        })}
      </AppText>
      <View
        testID={`stats-group-bar-${entry.group}`}
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={accessibleLabel}
        accessibilityValue={{ min: 0, max: 100, now: share }}
        style={[styles.barTrack, { backgroundColor: theme.tokens.primarySoft }]}
      >
        <View
          style={[
            styles.barFill,
            {
              width: `${widthPercent}%`,
              backgroundColor: theme.tokens.primaryText,
            },
          ]}
        />
      </View>
    </View>
  );
}

function resolveTopName(entry: WasteTopDiscarded, group: WasteStatsGroup, t: TFunction): string {
  if (entry.name !== null && entry.name.trim().length > 0) {
    return entry.name;
  }
  return group === 'PLATO_PREPARADO' ? t('stats.preparedDish') : t('stats.unknownProduct');
}

export function StatsScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const theme = useAppTheme();
  const language = i18n.language ?? 'es';
  const data = useStatsData();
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

  const [selection, setSelection] = useState<{
    householdId: string | null;
    month: string | null;
  }>(() => ({ householdId: activeHouseholdId, month: null }));

  const now = inventoryContext.now();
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
      return { stats: null, error: false };
    }
    try {
      return {
        stats: computeWasteStats(snapshot, { month: effectiveMonth, now }),
        error: false,
      };
    } catch {
      return { stats: null, error: true };
    }
  }, [snapshot, effectiveMonth, now]);

  if (!activeHouseholdId || !household) {
    return <Redirect href="/households" />;
  }

  const stats = computed.stats;
  const hasLocalMovements = (snapshot?.movements.length ?? 0) > 0;
  const showInitialLoading = loading && !hasLocalMovements;
  const hasPeriodData =
    stats !== null && (stats.consumedMovements > 0 || stats.discardedMovements > 0);
  const totalEstimatedValueCents = stats
    ? stats.estimatedValue.consumedValueCents + stats.estimatedValue.discardedValueCents
    : 0;
  const maxGroupValueCents = stats
    ? stats.byGroup.reduce(
        (max, entry) => Math.max(max, entry.consumedValueCents + entry.discardedValueCents),
        0,
      )
    : 0;

  const updateMonth = (nextMonth: string) => {
    setSelection({
      householdId: activeHouseholdId,
      month: nextMonth === currentMonth ? null : nextMonth,
    });
  };

  const content = () => {
    if (snapshotError || computed.error) {
      return (
        <ErrorState
          testID="stats-data-error"
          message={t('stats.errors.localData')}
          onRetry={reload}
          retryLabel={t('common.retry')}
          retryTestID="stats-data-retry"
        />
      );
    }
    if (showInitialLoading) {
      return <LoadingState testID="stats-loading" label={t('stats.loading')} />;
    }
    if (pageError && !hasLocalMovements) {
      return (
        <ErrorState
          testID="stats-error"
          message={t(pageError)}
          onRetry={() => void refreshFromNetwork(true)}
          retryLabel={t('common.retry')}
          retryTestID="stats-retry"
        />
      );
    }
    if (!stats) {
      return null;
    }

    const emptyTitle = selectedMonth
      ? t('stats.summary.emptyTitle')
      : t('stats.summary.emptyCurrentMonthTitle');
    const emptyBody = selectedMonth
      ? t('stats.summary.emptyBody')
      : t('stats.summary.emptyCurrentMonthBody');

    return (
      <>
        {pageError ? (
          <ErrorState
            testID="stats-error"
            message={t(pageError)}
            onRetry={() => void refreshFromNetwork(false)}
            retryLabel={t('common.retry')}
            retryTestID="stats-retry"
          />
        ) : null}

        <AppCard testID="stats-summary-card" style={styles.card}>
          <AppText variant="sectionTitle">{t('stats.summary.title')}</AppText>
          <View style={styles.monthNav}>
            <PillButton
              testID="stats-prev-month"
              variant="tonal"
              compact
              onPress={() => updateMonth(shiftPriceMonth(effectiveMonth, -1))}
              style={styles.monthButton}
            >
              {t('stats.month.previous')}
            </PillButton>
            <AppText variant="itemTitle" testID="stats-month-label" style={styles.monthLabel}>
              {formatPriceMonth(effectiveMonth, language)}
            </AppText>
            <PillButton
              testID="stats-next-month"
              variant="tonal"
              compact
              disabled={effectiveMonth >= currentMonth}
              onPress={() => updateMonth(shiftPriceMonth(effectiveMonth, 1))}
              style={styles.monthButton}
            >
              {t('stats.month.next')}
            </PillButton>
          </View>

          <View style={styles.statList}>
            <StatLine
              label={t('stats.summary.consumedMovements')}
              value={String(stats.consumedMovements)}
              valueTestID="stats-consumed-movements"
            />
            <StatLine
              label={t('stats.summary.discardedMovements')}
              value={String(stats.discardedMovements)}
              valueTestID="stats-discarded-movements"
            />
            <StatLine
              label={t('stats.summary.consumedValue')}
              value={formatPriceCents(stats.estimatedValue.consumedValueCents, language)}
              valueTestID="stats-consumed-value"
            />
            <StatLine
              label={t('stats.summary.discardedValue')}
              value={formatPriceCents(stats.estimatedValue.discardedValueCents, language)}
              valueTestID="stats-discarded-value"
            />
            <StatLine
              label={t('stats.summary.wasteRate')}
              value={formatWasteRatePercent(stats.estimatedValue.wasteRateScaled4, language)}
              valueTestID="stats-waste-rate"
            />
          </View>

          {stats.estimatedValue.unpricedConsumedMovements > 0 ? (
            <AppText
              variant="bodySecondary"
              color={theme.tokens.textMuted}
              testID="stats-unpriced-consumed"
            >
              {stats.estimatedValue.unpricedConsumedMovements === 1
                ? t('stats.summary.unpricedConsumedOne')
                : t('stats.summary.unpricedConsumedMany', {
                    count: stats.estimatedValue.unpricedConsumedMovements,
                  })}
            </AppText>
          ) : null}
          {stats.estimatedValue.unpricedDiscardedMovements > 0 ? (
            <AppText
              variant="bodySecondary"
              color={theme.tokens.textMuted}
              testID="stats-unpriced-discarded"
            >
              {stats.estimatedValue.unpricedDiscardedMovements === 1
                ? t('stats.summary.unpricedDiscardedOne')
                : t('stats.summary.unpricedDiscardedMany', {
                    count: stats.estimatedValue.unpricedDiscardedMovements,
                  })}
            </AppText>
          ) : null}

          {stats.byUnit.length > 0 ? (
            <View style={styles.unitSection}>
              <AppText variant="sectionTitle">{t('stats.summary.byUnit')}</AppText>
              {stats.byUnit.map((entry) => {
                const unitLabel = t(unitLabelKey(entry.unit));
                const consumed = `${formatStatsQuantity(
                  entry.consumedQuantityMilli,
                  language,
                )} ${unitLabel}`;
                const discarded = `${formatStatsQuantity(
                  entry.discardedQuantityMilli,
                  language,
                )} ${unitLabel}`;
                return (
                  <View
                    key={entry.unit}
                    testID={`stats-unit-${entry.unit}`}
                    accessible
                    accessibilityLabel={t('stats.summary.unitAccessibility', {
                      unit: unitLabel,
                      consumed,
                      discarded,
                    })}
                    style={styles.unitRow}
                  >
                    <AppText variant="itemTitle" style={styles.unitName}>
                      {unitLabel}
                    </AppText>
                    <AppText
                      variant="bodySecondary"
                      color={theme.tokens.textMuted}
                      testID={`stats-unit-${entry.unit}-consumed`}
                    >
                      {t('stats.summary.unitConsumed', { quantity: consumed })}
                    </AppText>
                    <AppText
                      variant="bodySecondary"
                      color={theme.tokens.textMuted}
                      testID={`stats-unit-${entry.unit}-discarded`}
                    >
                      {t('stats.summary.unitDiscarded', { quantity: discarded })}
                    </AppText>
                  </View>
                );
              })}
            </View>
          ) : null}

          {!hasPeriodData ? (
            <EmptyState testID="stats-empty" title={emptyTitle} description={emptyBody} />
          ) : null}

          <NoticeBanner tone="info" testID="stats-estimated-note" message={t('stats.value.note')} />
        </AppCard>

        <AppText variant="sectionTitle" testID="stats-groups-title">
          {t('stats.groups.title')}
        </AppText>
        <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
          {t('stats.groups.subtitle')}
        </AppText>
        {stats.byGroup.length === 0 ? (
          <EmptyState
            testID="stats-groups-empty"
            title={t('stats.groups.emptyTitle')}
            description={t('stats.groups.emptyBody')}
          />
        ) : (
          <AppCard testID="stats-groups-card" style={styles.card}>
            {stats.byGroup.map((entry) => (
              <GroupRow
                key={entry.group}
                entry={entry}
                language={language}
                totalValueCents={totalEstimatedValueCents}
                maxValueCents={maxGroupValueCents}
              />
            ))}
          </AppCard>
        )}

        <AppText variant="sectionTitle" testID="stats-top-title">
          {t('stats.top.title')}
        </AppText>
        <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
          {t('stats.top.subtitle')}
        </AppText>
        {stats.topDiscarded.length === 0 ? (
          <EmptyState
            testID="stats-top-empty"
            title={t('stats.top.emptyTitle')}
            description={t('stats.top.emptyBody')}
          />
        ) : (
          <View style={styles.topList}>
            {stats.topDiscarded.map((entry, index) => {
              const name = resolveTopName(entry, entry.group, t);
              const groupLabel = t(statsGroupLabelKey(entry.group));
              const quantity = `${formatStatsQuantity(entry.discardedQuantityMilli, language)} ${t(
                unitLabelKey(entry.unit),
              )}`;
              const meta = t('stats.top.meta', { group: groupLabel, quantity });
              const estimatedValueCents = entry.estimatedValueCents;
              const priced = estimatedValueCents !== null;
              const value = priced
                ? formatPriceCents(estimatedValueCents, language)
                : t('stats.top.unpriced');
              return (
                <ListRow
                  key={`${entry.productId ?? 'none'}-${entry.unit}`}
                  testID={`stats-top-${index}`}
                  titleTestID={`stats-top-name-${index}`}
                  subtitleTestID={`stats-top-meta-${index}`}
                  title={name}
                  subtitle={meta}
                  accessibilityLabel={t('stats.top.itemAccessibility', {
                    name,
                    meta,
                    value,
                  })}
                  right={
                    <AppText
                      variant="itemTitle"
                      color={priced ? undefined : theme.tokens.textMuted}
                      testID={`stats-top-value-${index}`}
                    >
                      {value}
                    </AppText>
                  }
                />
              );
            })}
          </View>
        )}
      </>
    );
  };

  return (
    <AppScreen
      testID="stats-scroll"
      refreshing={refreshing}
      onRefresh={() => void refreshFromNetwork(false)}
      header={
        <HeroHeader
          title={t('stats.title')}
          subtitle={t('stats.subtitle', { household: household.name })}
          actions={
            <AppIconButton
              testID="stats-back"
              icon="arrow-left"
              iconColor={theme.tokens.onPrimary}
              accessibilityLabel={t('stats.back')}
              onPress={() => router.back()}
            />
          }
        >
          {!isOnline ? (
            <NoticeBanner
              tone="info"
              testID="stats-offline-notice"
              message={t('stats.offlineNotice')}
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
  card: { gap: spacing.sm },
  monthNav: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.xs,
  },
  monthButton: { flex: 1, minWidth: 110 },
  monthLabel: { flexBasis: '100%', textAlign: 'center' },
  statList: { gap: spacing.xxs },
  statLine: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.xs,
  },
  unitSection: { gap: spacing.xs },
  unitRow: {
    gap: 2,
    paddingVertical: spacing.xxs,
  },
  unitName: { flexShrink: 1 },
  groupRow: { gap: spacing.xxs },
  barTrack: {
    height: 10,
    borderRadius: radii.badge,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: radii.badge,
  },
  topList: { gap: spacing.sm },
});
