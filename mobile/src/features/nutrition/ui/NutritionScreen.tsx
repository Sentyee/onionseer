import { Redirect, useFocusEffect } from 'expo-router';
import type { TFunction } from 'i18next';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useIsOnline } from '@/src/core/network/useIsOnline';
import { AppBottomNav } from '@/src/core/ui/AppBottomNav';
import { AppCard } from '@/src/core/ui/AppCard';
import { AppScreen } from '@/src/core/ui/AppScreen';
import { AppText } from '@/src/core/ui/AppText';
import { Badge, type BadgeTone } from '@/src/core/ui/Badge';
import { FormField } from '@/src/core/ui/FormField';
import { HeroHeader } from '@/src/core/ui/HeroHeader';
import { PillButton } from '@/src/core/ui/PillButton';
import { EmptyState, ErrorState, LoadingState, NoticeBanner } from '@/src/core/ui/StateViews';
import { useAppTheme } from '@/src/core/ui/theme';
import { radii, spacing } from '@/src/core/ui/tokens';
import { useSessionStore } from '@/src/features/auth/data/sessionStore';
import type { FoodGroup } from '@/src/features/catalog/domain/catalog';
import { listCachedHouseholds } from '@/src/features/household/data/householdRepository';
import { subscribeLocalDataChanges } from '@/src/features/inventory/data/localChangeNotifier';
import { useSyncRuntimeStore } from '@/src/features/inventory/data/sync/syncStateStore';
import { foodGroupLabelKey, unitLabelKey } from '@/src/features/inventory/domain/labels';
import { formatMilliToQuantity } from '@/src/features/inventory/domain/quantity';
import {
  computeDietSuggestions,
  type DietSuggestion,
  type DietSuggestionsResult,
} from '@/src/features/nutrition/domain/dietSuggestions';
import {
  computeNutritionBalance,
  type NutritionBalanceResult,
  type NutritionBalanceStatus,
} from '@/src/features/nutrition/domain/nutritionBalance';
import {
  addCalendarDays,
  localDateOfInstant,
  mondayWeekStart,
  NUTRITION_MAX_LOOKBACK_WEEKS,
  resolveNutritionWeek,
  type NutritionWeek,
} from '@/src/features/nutrition/domain/nutritionCalendar';
import {
  formatNutritionDay,
  formatNutritionWeekRange,
  formatRations,
} from '@/src/features/nutrition/domain/nutritionFormat';
import {
  computeConsumptionDetail,
  filterConsumedFoodEntries,
  type ConsumedFoodEntry,
  type NutritionConsumptionDetail,
} from '@/src/features/nutrition/domain/nutritionHistory';
import {
  computePantryWarnings,
  type NutritionPantryWarning,
} from '@/src/features/nutrition/domain/nutritionWarnings';
import { useNutritionTargets } from '@/src/features/nutrition/ui/useNutritionTargets';
import {
  addDietSuggestionToShoppingList,
  findPendingShoppingItemForDietSuggestion,
  type DietSuggestionShoppingInput,
} from '@/src/features/shopping/domain/dietSuggestions';
import {
  getAppDatabase,
  getInventoryStore,
  getNutritionLocalRepository,
  inventoryContext,
} from '@/src/services';

interface ComputedWeek {
  result: NutritionBalanceResult | null;
  detail: NutritionConsumptionDetail | null;
  pantryWarnings: NutritionPantryWarning[];
  suggestions: DietSuggestionsResult | null;
  error: boolean;
}

interface SuggestionFeedback {
  householdId: string;
  tone: 'success' | 'warning';
  key: string;
}

function statusTone(status: NutritionBalanceStatus): BadgeTone {
  if (status === 'BALANCED') {
    return 'success';
  }
  if (status === 'IN_PROGRESS') {
    return 'neutral';
  }
  return 'warning';
}

function warningMessage(t: TFunction, warning: NutritionPantryWarning): string {
  switch (warning.code) {
    case 'NO_FRESH_PRODUCE':
      return t('nutrition.pantry.noFreshProduce');
    case 'NO_STOCK_GROUP': {
      const group = warning.groups[0] as FoodGroup;
      return t('nutrition.pantry.noStockGroup', { group: t(foodGroupLabelKey(group)) });
    }
    case 'LOW_WEEKLY_GROUPS':
    default:
      return t('nutrition.pantry.lowWeeklyGroups', {
        groups: warning.groups.map((group) => t(foodGroupLabelKey(group))).join(', '),
      });
  }
}

function warningTestId(warning: NutritionPantryWarning): string {
  if (warning.code === 'NO_STOCK_GROUP') {
    return `nutrition-warning-${warning.code}-${warning.groups[0]}`;
  }
  return `nutrition-warning-${warning.code}`;
}

export function NutritionScreen() {
  const { t, i18n } = useTranslation();
  const language = i18n.language ?? 'es';
  const theme = useAppTheme();
  const isOnline = useIsOnline();

  const activeHouseholdId = useSessionStore((state) => state.activeHouseholdId);
  const runtime = useSyncRuntimeStore((state) =>
    activeHouseholdId ? state.households[activeHouseholdId] : undefined,
  );
  const runtimeVersion = runtime?.version ?? 0;

  const [refreshToken, setRefreshToken] = useState(0);
  const [suggestionFeedback, setSuggestionFeedback] = useState<SuggestionFeedback | null>(null);
  const [selection, setSelection] = useState<{
    householdId: string | null;
    weekStart: string | null;
    foodQuery: string;
  }>(() => ({
    householdId: activeHouseholdId,
    weekStart: null,
    foodQuery: '',
  }));
  const selectionIsCurrent = selection.householdId === activeHouseholdId;
  const selectedWeekStart = selectionIsCurrent ? selection.weekStart : null;
  const foodQuery = selectionIsCurrent ? selection.foodQuery : '';

  const updateSelection = useCallback(
    (patch: { weekStart?: string | null; foodQuery?: string }) => {
      setSelection((previous) => {
        const isCurrent = previous.householdId === activeHouseholdId;
        return {
          householdId: activeHouseholdId,
          weekStart:
            patch.weekStart !== undefined ? patch.weekStart : isCurrent ? previous.weekStart : null,
          foodQuery:
            patch.foodQuery !== undefined ? patch.foodQuery : isCurrent ? previous.foodQuery : '',
        };
      });
    },
    [activeHouseholdId],
  );

  const reload = useCallback(() => {
    setRefreshToken((value) => value + 1);
  }, []);
  useFocusEffect(reload);

  useEffect(
    () =>
      subscribeLocalDataChanges((changedHouseholdId) => {
        if (changedHouseholdId === activeHouseholdId) {
          reload();
        }
      }),
    [activeHouseholdId, reload],
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        reload();
      }
    });
    return () => subscription.remove();
  }, [reload]);

  const household = useMemo(() => {
    if (!activeHouseholdId) {
      return null;
    }
    void refreshToken;
    return (
      listCachedHouseholds(getAppDatabase()).find((item) => item.id === activeHouseholdId) ?? null
    );
  }, [activeHouseholdId, refreshToken]);

  const targetsState = useNutritionTargets();

  const snapshotState = useMemo(() => {
    if (!activeHouseholdId) {
      return { snapshot: null, error: false };
    }
    void refreshToken;
    void runtimeVersion;
    try {
      return {
        snapshot: getNutritionLocalRepository().loadSnapshot(activeHouseholdId),
        error: false,
      };
    } catch {
      return { snapshot: null, error: true };
    }
  }, [activeHouseholdId, refreshToken, runtimeVersion]);

  const timeZone = household?.timezone ?? 'UTC';
  const now = inventoryContext.now();
  const today = localDateOfInstant(now, timeZone);
  const currentWeekStart = mondayWeekStart(today);
  const oldestWeekStart = addCalendarDays(currentWeekStart, -NUTRITION_MAX_LOOKBACK_WEEKS * 7);

  const week: NutritionWeek = useMemo(() => {
    try {
      return resolveNutritionWeek(today, selectedWeekStart);
    } catch {
      return resolveNutritionWeek(today, null);
    }
  }, [today, selectedWeekStart]);

  const snapshot = snapshotState.snapshot;
  const computed = useMemo<ComputedWeek>(() => {
    if (!activeHouseholdId || !household || !targetsState.targets || !snapshot) {
      return {
        result: null,
        detail: null,
        pantryWarnings: [],
        suggestions: null,
        error: false,
      };
    }
    try {
      const result = computeNutritionBalance({
        householdId: activeHouseholdId,
        now,
        timeZone: household.timezone,
        weekStart: week.weekStart,
        targets: targetsState.targets,
        movements: snapshot.movements,
        items: snapshot.items,
        products: snapshot.products,
        foods: snapshot.foods,
      });
      const detail = computeConsumptionDetail({
        householdId: activeHouseholdId,
        timeZone: household.timezone,
        today,
        weekStart: week.weekStart,
        movements: snapshot.movements,
        items: snapshot.items,
        products: snapshot.products,
        foods: snapshot.foods,
      });
      const pantryWarnings = computePantryWarnings({
        householdId: activeHouseholdId,
        groups: result.groups,
        activeItems: snapshot.items,
        products: snapshot.products,
        foods: snapshot.foods,
      });
      const currentBalance =
        week.weekStart === currentWeekStart
          ? result
          : computeNutritionBalance({
              householdId: activeHouseholdId,
              now,
              timeZone: household.timezone,
              weekStart: null,
              targets: targetsState.targets,
              movements: snapshot.movements,
              items: snapshot.items,
              products: snapshot.products,
              foods: snapshot.foods,
            });
      const suggestions = computeDietSuggestions({
        householdId: activeHouseholdId,
        targets: targetsState.targets,
        balance: currentBalance,
        activeItems: snapshot.items,
        products: snapshot.products,
        foods: snapshot.foods,
        catalogFoods: snapshot.catalogFoods,
      });
      return { result, detail, pantryWarnings, suggestions, error: false };
    } catch {
      return {
        result: null,
        detail: null,
        pantryWarnings: [],
        suggestions: null,
        error: true,
      };
    }
  }, [
    activeHouseholdId,
    household,
    targetsState.targets,
    snapshot,
    now,
    today,
    week.weekStart,
    currentWeekStart,
  ]);

  const filteredFoods = useMemo(
    () => (computed.detail ? filterConsumedFoodEntries(computed.detail.entries, foodQuery) : []),
    [computed.detail, foodQuery],
  );

  if (!activeHouseholdId || !household) {
    return <Redirect href="/households" />;
  }

  const onPreviousWeek = () => {
    const previous = addCalendarDays(week.weekStart, -7);
    if (previous >= oldestWeekStart) {
      updateSelection({ weekStart: previous });
    }
  };

  const onNextWeek = () => {
    const next = addCalendarDays(week.weekStart, 7);
    if (next <= currentWeekStart) {
      updateSelection({ weekStart: next === currentWeekStart ? null : next });
    }
  };

  const store = getInventoryStore();
  const languageIsEnglish = language.toLowerCase().startsWith('en');
  const suggestionName = (suggestion: DietSuggestion) =>
    languageIsEnglish ? suggestion.nameEn : suggestion.nameEs;
  const suggestionInput = (suggestion: DietSuggestion): DietSuggestionShoppingInput => ({
    foodCatalogId: suggestion.foodCatalogId,
    name: suggestionName(suggestion),
    quantityMilli: suggestion.quantityMilli,
    unit: suggestion.unit,
  });
  const onAddSuggestion = (suggestion: DietSuggestion) => {
    setSuggestionFeedback(null);
    try {
      addDietSuggestionToShoppingList(
        store,
        inventoryContext,
        activeHouseholdId,
        suggestionInput(suggestion),
      );
      setSuggestionFeedback({
        householdId: activeHouseholdId,
        tone: 'success',
        key: 'nutrition.suggestions.added',
      });
      reload();
    } catch {
      setSuggestionFeedback({
        householdId: activeHouseholdId,
        tone: 'warning',
        key: 'nutrition.suggestions.error',
      });
    }
  };
  const visibleSuggestionFeedback =
    suggestionFeedback?.householdId === activeHouseholdId ? suggestionFeedback : null;

  const result = computed.result;
  const detail = computed.detail;
  const hasConsumptions =
    result !== null &&
    (result.totals.totalRations > 0 ||
      result.warnings.length > 0 ||
      (detail !== null && detail.entries.length > 0));
  const unclassifiedWarning = result?.warnings.find(
    (warning) => warning.code === 'UNCLASSIFIED_CONSUMPTIONS',
  );
  const unconvertibleWarning = result?.warnings.find(
    (warning) => warning.code === 'UNCONVERTIBLE_CONSUMPTIONS',
  );

  const renderDetailEntry = (entry: ConsumedFoodEntry) => {
    const displayName =
      entry.name ??
      (entry.kind === 'PREPARED_DISH'
        ? t('inventory.preparedDish')
        : t('nutrition.detail.unknownFood'));
    return (
      <AppCard key={entry.key} testID={`nutrition-food-${entry.key}`} style={styles.foodCard}>
        <View style={styles.foodHeader}>
          <AppText
            variant="itemTitle"
            style={styles.flex}
            testID={`nutrition-food-name-${entry.key}`}
          >
            {displayName}
          </AppText>
          {entry.group ? <Badge label={t(foodGroupLabelKey(entry.group))} tone="neutral" /> : null}
        </View>
        <View style={styles.foodEvents}>
          {entry.events.map((event) => (
            <AppText
              key={event.id}
              variant="bodySecondary"
              color={theme.tokens.textMuted}
              testID={`nutrition-event-${event.id}`}
            >
              {t('nutrition.detail.event', {
                date: formatNutritionDay(event.date, language),
                quantity: formatMilliToQuantity(event.quantityMilli),
                unit: t(unitLabelKey(event.unit)),
              })}
            </AppText>
          ))}
        </View>
        {entry.previousConsumedOn !== null && entry.daysSincePrevious !== null ? (
          <AppText
            variant="bodySecondary"
            color={theme.tokens.textMuted}
            testID={`nutrition-previous-${entry.key}`}
          >
            {entry.daysSincePrevious === 1
              ? t('nutrition.detail.previousOne', {
                  date: formatNutritionDay(entry.previousConsumedOn, language),
                })
              : t('nutrition.detail.previous', {
                  days: entry.daysSincePrevious,
                  date: formatNutritionDay(entry.previousConsumedOn, language),
                })}
          </AppText>
        ) : (
          <AppText
            variant="bodySecondary"
            color={theme.tokens.textMuted}
            testID={`nutrition-previous-${entry.key}`}
          >
            {t('nutrition.detail.noPrevious')}
          </AppText>
        )}
      </AppCard>
    );
  };

  return (
    <AppScreen
      testID="nutrition-scroll"
      bottomNav={<AppBottomNav active="nutrition" />}
      header={
        <HeroHeader
          title={t('nutrition.title')}
          subtitle={t('nutrition.subtitle', { household: household.name })}
        >
          {!isOnline ? (
            <NoticeBanner
              tone="info"
              testID="nutrition-offline-notice"
              message={t('nutrition.offlineNotice')}
            />
          ) : null}
        </HeroHeader>
      }
    >
      {targetsState.targets === null ? (
        targetsState.phase === 'loading' ? (
          <LoadingState testID="nutrition-loading" label={t('nutrition.loading')} />
        ) : targetsState.phase === 'error' ? (
          <ErrorState
            testID="nutrition-targets-error"
            message={t('nutrition.errors.targets')}
            retryLabel={t('common.retry')}
            retryTestID="nutrition-retry"
            onRetry={targetsState.retry}
          />
        ) : (
          <EmptyState
            testID="nutrition-no-targets"
            title={t('nutrition.targetsUnavailableTitle')}
            description={t('nutrition.targetsUnavailableBody')}
            actionLabel={t('common.retry')}
            actionTestID="nutrition-retry"
            onAction={targetsState.retry}
          />
        )
      ) : snapshotState.error || computed.error ? (
        <ErrorState
          testID="nutrition-data-error"
          message={t('nutrition.errors.localData')}
          retryLabel={t('common.retry')}
          retryTestID="nutrition-data-retry"
          onRetry={reload}
        />
      ) : result && detail ? (
        <>
          {targetsState.errorKey ? (
            <NoticeBanner
              tone="warning"
              testID="nutrition-sync-error"
              message={t(targetsState.errorKey)}
            />
          ) : null}

          <AppCard testID="nutrition-week-card" style={styles.weekCard}>
            <View style={styles.weekHeader}>
              <View style={styles.flex}>
                <AppText variant="sectionTitle" testID="nutrition-panel-title">
                  {t('nutrition.panel.title')}
                </AppText>
                <AppText
                  variant="bodySecondary"
                  color={theme.tokens.textMuted}
                  testID="nutrition-week-range"
                >
                  {t('nutrition.week.range', {
                    range: formatNutritionWeekRange(result.weekStart, result.weekEnd, language),
                  })}
                </AppText>
                <AppText
                  variant="bodySecondary"
                  color={theme.tokens.textMuted}
                  testID="nutrition-week-elapsed"
                >
                  {t('nutrition.week.elapsed', { day: result.elapsedDays })}
                </AppText>
              </View>
              <Badge
                testID="nutrition-week-badge"
                label={
                  result.inProgress ? t('nutrition.week.current') : t('nutrition.week.complete')
                }
                tone={result.inProgress ? 'warning' : 'success'}
                labelTestID="nutrition-week-badge-text"
              />
            </View>

            <View style={styles.weekNav}>
              <PillButton
                testID="nutrition-prev-week"
                variant="tonal"
                compact
                onPress={onPreviousWeek}
                disabled={week.weekStart <= oldestWeekStart}
                style={styles.weekNavButton}
              >
                {t('nutrition.week.previous')}
              </PillButton>
              <PillButton
                testID="nutrition-next-week"
                variant="tonal"
                compact
                onPress={onNextWeek}
                disabled={week.weekStart >= currentWeekStart}
                style={styles.weekNavButton}
              >
                {t('nutrition.week.next')}
              </PillButton>
            </View>

            {result.inProgress && result.elapsedDays < 5 ? (
              <NoticeBanner
                tone="info"
                testID="nutrition-in-progress-notice"
                message={t('nutrition.week.inProgressNotice')}
              />
            ) : null}

            {!hasConsumptions ? (
              <EmptyState
                testID="nutrition-empty"
                title={t('nutrition.panel.emptyTitle')}
                description={t('nutrition.panel.emptyBody')}
              />
            ) : (
              <>
                <View style={styles.groups}>
                  {result.groups.map((group) => {
                    const label = t(foodGroupLabelKey(group.group));
                    const statusLabel = t(`nutrition.status.${group.status}`);
                    const hasTarget = group.targetRations > 0;
                    const ratio = hasTarget ? Math.min(group.rations / group.targetRations, 1) : 0;
                    const rationsText = hasTarget
                      ? t('nutrition.group.rations', {
                          rations: formatRations(group.rations),
                          target: formatRations(group.targetRations),
                        })
                      : t('nutrition.group.noTarget', {
                          rations: formatRations(group.rations),
                        });
                    return (
                      <View
                        key={group.group}
                        testID={`nutrition-group-${group.group}`}
                        style={styles.groupRow}
                      >
                        <View style={styles.groupHeader}>
                          <AppText variant="itemTitle">{label}</AppText>
                          <Badge
                            testID={`nutrition-group-status-${group.group}`}
                            label={statusLabel}
                            labelTestID={`nutrition-group-status-text-${group.group}`}
                            tone={statusTone(group.status)}
                          />
                        </View>
                        <AppText
                          variant="bodySecondary"
                          color={theme.tokens.textMuted}
                          testID={`nutrition-group-rations-${group.group}`}
                        >
                          {rationsText}
                        </AppText>
                        {hasTarget ? (
                          <View
                            testID={`nutrition-group-bar-${group.group}`}
                            accessibilityRole="progressbar"
                            accessibilityLabel={t('nutrition.group.progressLabel', {
                              group: label,
                              rations: formatRations(group.rations),
                              target: formatRations(group.targetRations),
                            })}
                            accessibilityValue={{
                              min: 0,
                              max: group.targetRations,
                              now: Math.min(group.rations, group.targetRations),
                              text: rationsText,
                            }}
                            style={[styles.barTrack, { backgroundColor: theme.tokens.primarySoft }]}
                          >
                            <View
                              style={[
                                styles.barFill,
                                {
                                  width: `${Math.round(ratio * 100)}%`,
                                  backgroundColor:
                                    group.status === 'HIGH'
                                      ? theme.tokens.accent
                                      : theme.tokens.primaryText,
                                },
                              ]}
                            />
                          </View>
                        ) : null}
                      </View>
                    );
                  })}
                </View>

                <View style={styles.unclassified}>
                  <AppText variant="itemTitle" testID="nutrition-unclassified">
                    {t('nutrition.unclassified', {
                      rations: formatRations(result.unclassifiedRations),
                    })}
                  </AppText>
                  {unclassifiedWarning ? (
                    <AppText
                      variant="bodySecondary"
                      color={theme.tokens.textMuted}
                      testID="nutrition-unclassified-hint"
                    >
                      {unclassifiedWarning.count === 1
                        ? t('nutrition.unclassifiedHintOne')
                        : t('nutrition.unclassifiedHintMany', {
                            count: unclassifiedWarning.count,
                          })}
                    </AppText>
                  ) : null}
                </View>

                {unconvertibleWarning ? (
                  <NoticeBanner
                    tone="warning"
                    testID="nutrition-unconvertible-warning"
                    message={
                      unconvertibleWarning.count === 1
                        ? t('nutrition.resultWarnings.unconvertibleOne')
                        : t('nutrition.resultWarnings.unconvertibleMany', {
                            count: unconvertibleWarning.count,
                          })
                    }
                  />
                ) : null}
              </>
            )}

            <NoticeBanner
              tone="info"
              testID="nutrition-estimate-notice"
              message={t('nutrition.estimateNotice')}
            />
          </AppCard>

          <AppText variant="sectionTitle">{t('nutrition.pantry.title')}</AppText>
          {computed.pantryWarnings.length === 0 ? (
            <NoticeBanner
              tone="success"
              testID="nutrition-pantry-ok"
              message={t('nutrition.pantry.balanced')}
            />
          ) : (
            computed.pantryWarnings.map((warning) => (
              <NoticeBanner
                key={warningTestId(warning)}
                tone="warning"
                testID={warningTestId(warning)}
                message={warningMessage(t, warning)}
              />
            ))
          )}

          <AppText variant="sectionTitle" testID="nutrition-suggestions-title">
            {t('nutrition.suggestions.title')}
          </AppText>
          <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
            {t('nutrition.suggestions.subtitle')}
          </AppText>
          {visibleSuggestionFeedback ? (
            <NoticeBanner
              tone={visibleSuggestionFeedback.tone}
              testID="nutrition-suggestion-feedback"
              message={t(visibleSuggestionFeedback.key)}
            />
          ) : null}
          {!computed.suggestions || computed.suggestions.suggestions.length === 0 ? (
            <NoticeBanner
              tone="info"
              testID="nutrition-suggestions-empty"
              message={t('nutrition.suggestions.empty')}
            />
          ) : (
            <View style={styles.suggestionList}>
              {computed.suggestions.suggestions.map((suggestion) => {
                const name = suggestionName(suggestion);
                const groupLabel = t(foodGroupLabelKey(suggestion.group));
                const pending = findPendingShoppingItemForDietSuggestion(
                  store,
                  activeHouseholdId,
                  suggestionInput(suggestion),
                );
                return (
                  <AppCard
                    key={suggestion.group}
                    testID={`nutrition-suggestion-${suggestion.group}`}
                    style={styles.suggestionCard}
                  >
                    <View style={styles.suggestionHeader}>
                      <AppText
                        variant="itemTitle"
                        style={styles.flex}
                        testID={`nutrition-suggestion-food-${suggestion.group}`}
                      >
                        {name}
                      </AppText>
                      <Badge label={groupLabel} tone="neutral" />
                    </View>
                    <AppText
                      variant="bodySecondary"
                      testID={`nutrition-suggestion-amount-${suggestion.group}`}
                    >
                      {t('nutrition.suggestions.amount', {
                        quantity: formatMilliToQuantity(suggestion.quantityMilli),
                        unit: t(unitLabelKey(suggestion.unit)),
                        food: name,
                      })}
                    </AppText>
                    <AppText
                      variant="bodySecondary"
                      color={theme.tokens.textMuted}
                      testID={`nutrition-suggestion-reason-${suggestion.group}`}
                    >
                      {t(
                        suggestion.reason === 'LOW'
                          ? 'nutrition.suggestions.reasonLow'
                          : 'nutrition.suggestions.reasonNoStock',
                        { group: groupLabel },
                      )}
                    </AppText>
                    {pending ? (
                      <AppText
                        variant="bodySecondary"
                        color={theme.tokens.textMuted}
                        testID={`nutrition-suggestion-pending-${suggestion.group}`}
                      >
                        {t('nutrition.suggestions.pendingHint')}
                      </AppText>
                    ) : null}
                    <PillButton
                      testID={`nutrition-suggestion-add-${suggestion.group}`}
                      variant="primary"
                      compact
                      onPress={() => onAddSuggestion(suggestion)}
                      disabled={pending !== null}
                    >
                      {pending
                        ? t('nutrition.suggestions.alreadyInList')
                        : t('nutrition.suggestions.addButton')}
                    </PillButton>
                  </AppCard>
                );
              })}
            </View>
          )}

          {detail.entries.length > 0 ? (
            <>
              <AppText variant="sectionTitle" testID="nutrition-detail-title">
                {t('nutrition.detail.title')}
              </AppText>
              <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
                {t('nutrition.detail.subtitle')}
              </AppText>
              <FormField
                testID="nutrition-food-search"
                label={t('nutrition.detail.searchLabel')}
                placeholder={t('nutrition.detail.searchPlaceholder')}
                value={foodQuery}
                onChangeText={(value) => updateSelection({ foodQuery: value })}
                autoCapitalize="none"
                autoCorrect={false}
              />
              {filteredFoods.length === 0 ? (
                <AppText
                  variant="bodySecondary"
                  color={theme.tokens.textMuted}
                  testID="nutrition-detail-empty"
                >
                  {t('nutrition.detail.empty')}
                </AppText>
              ) : (
                <View style={styles.foodList}>{filteredFoods.map(renderDetailEntry)}</View>
              )}
            </>
          ) : null}
        </>
      ) : null}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  weekCard: { gap: spacing.sm },
  weekHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.xs,
  },
  weekNav: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  weekNavButton: { flex: 1, minWidth: 120 },
  groups: { gap: spacing.sm },
  groupRow: {
    gap: spacing.xxs,
    paddingVertical: spacing.xxs,
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  barTrack: {
    height: 10,
    borderRadius: radii.badge,
    overflow: 'hidden',
    marginTop: spacing.xxs,
  },
  barFill: {
    height: '100%',
    borderRadius: radii.badge,
  },
  unclassified: { gap: spacing.xxs, paddingTop: spacing.xs },
  suggestionList: { gap: spacing.sm },
  suggestionCard: { gap: spacing.xs },
  suggestionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  foodList: { gap: spacing.sm },
  foodCard: { gap: spacing.xs },
  foodHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  foodEvents: { gap: 2 },
});
