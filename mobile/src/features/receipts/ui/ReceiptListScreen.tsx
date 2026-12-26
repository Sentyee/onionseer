import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppIconButton as IconButton } from '@/src/core/ui/AppIconButton';
import { useTranslation } from 'react-i18next';

import { apiErrorKey } from '@/src/core/network/apiError';
import { useIsOnline } from '@/src/core/network/useIsOnline';
import { AppCard } from '@/src/core/ui/AppCard';
import { AppScreen } from '@/src/core/ui/AppScreen';
import { AppText } from '@/src/core/ui/AppText';
import { Badge } from '@/src/core/ui/Badge';
import { HeroHeader } from '@/src/core/ui/HeroHeader';
import { PillButton } from '@/src/core/ui/PillButton';
import { EmptyState, ErrorState, LoadingState, NoticeBanner } from '@/src/core/ui/StateViews';
import { useAppTheme } from '@/src/core/ui/theme';
import { spacing } from '@/src/core/ui/tokens';
import { useSessionStore } from '@/src/features/auth/data/sessionStore';
import { listCachedHouseholds } from '@/src/features/household/data/householdRepository';
import { subscribeLocalDataChanges } from '@/src/features/inventory/data/localChangeNotifier';
import { ReceiptError, receiptErrorKey } from '@/src/features/receipts/domain/errors';
import {
  receiptErrorReasonKey,
  receiptStatusLabelKey,
  receiptStatusTone,
} from '@/src/features/receipts/domain/labels';
import { formatCents } from '@/src/features/receipts/domain/money';
import { getAppDatabase, getReceiptRepository, getReceiptService } from '@/src/services';

export default function ReceiptListScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const theme = useAppTheme();
  const isOnline = useIsOnline();

  const activeHouseholdId = useSessionStore((state) => state.activeHouseholdId);
  const repository = getReceiptRepository();
  const service = getReceiptService();

  const [refreshToken, setRefreshToken] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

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

  const household = useMemo(() => {
    if (!activeHouseholdId) {
      return null;
    }
    void refreshToken;
    return (
      listCachedHouseholds(getAppDatabase()).find((item) => item.id === activeHouseholdId) ?? null
    );
  }, [activeHouseholdId, refreshToken]);

  const receipts = useMemo(() => {
    if (!activeHouseholdId) {
      return [];
    }
    void refreshToken;
    return repository.listReceipts(activeHouseholdId);
  }, [activeHouseholdId, refreshToken, repository]);

  const runNetworkRefresh = useCallback(
    async (initial: boolean) => {
      if (!activeHouseholdId) {
        return;
      }
      await Promise.resolve();
      if (initial) {
        setLoading(true);
      }
      if (!isOnline) {
        if (initial) {
          setLoading(false);
        }
        return;
      }
      setRefreshing(true);
      try {
        await service.syncPending(activeHouseholdId);
        await service.refreshCache(activeHouseholdId);
        setPageError(null);
      } catch (error) {
        setPageError(apiErrorKey(error));
      } finally {
        setRefreshing(false);
        if (initial) {
          setLoading(false);
        }
        reload();
      }
    },
    [activeHouseholdId, isOnline, reload, service],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void runNetworkRefresh(true);
    }, 0);
    return () => clearTimeout(timer);
  }, [runNetworkRefresh]);

  if (!activeHouseholdId || !household) {
    return <Redirect href="/households" />;
  }

  const onDelete = async (receiptId: string) => {
    setActionError(null);
    try {
      await service.deleteReceipt(activeHouseholdId, receiptId);
      setDeletingId(null);
      reload();
    } catch (error) {
      setDeletingId(null);
      if (error instanceof ReceiptError) {
        setActionError(receiptErrorKey(error));
      } else {
        setActionError(apiErrorKey(error));
      }
    }
  };

  const showInitialLoading = loading && receipts.length === 0;
  const language = i18n.language ?? 'es';

  return (
    <AppScreen
      testID="receipts-list"
      refreshing={refreshing}
      onRefresh={() => void runNetworkRefresh(false)}
      header={
        <HeroHeader
          title={t('receipts.list.title')}
          subtitle={household.name}
          actions={
            <IconButton
              testID="receipts-back"
              icon="arrow-left"
              iconColor={theme.tokens.onPrimary}
              accessibilityLabel={t('receipts.back')}
              onPress={() => router.back()}
            />
          }
        >
          {!isOnline ? (
            <NoticeBanner
              tone="info"
              testID="receipts-offline-notice"
              message={t('receipts.list.offlineNotice')}
            />
          ) : null}
        </HeroHeader>
      }
      dock={
        <PillButton
          testID="receipts-scan"
          variant="accent"
          icon="camera-outline"
          onPress={() => router.push('/receipts/scan')}
        >
          {t('receipts.list.scanButton')}
        </PillButton>
      }
    >
      {actionError ? (
        <NoticeBanner tone="danger" testID="receipts-action-error" message={t(actionError)} />
      ) : null}

      {showInitialLoading ? (
        <LoadingState testID="receipts-loading" label={t('receipts.list.loading')} />
      ) : pageError && receipts.length === 0 ? (
        <ErrorState
          testID="receipts-error"
          message={t(pageError)}
          onRetry={() => void runNetworkRefresh(true)}
          retryLabel={t('common.retry')}
          retryTestID="receipts-retry"
        />
      ) : (
        <>
          {pageError ? (
            <ErrorState
              testID="receipts-error"
              message={t(pageError)}
              onRetry={() => void runNetworkRefresh(false)}
              retryLabel={t('common.retry')}
              retryTestID="receipts-retry"
            />
          ) : null}

          {receipts.length === 0 ? (
            <EmptyState
              testID="receipts-empty"
              title={t('receipts.list.emptyTitle')}
              description={t('receipts.list.emptyBody')}
            />
          ) : (
            <View style={styles.list}>
              {receipts.map((receipt) => {
                const metaParts = [
                  receipt.purchasedAt ?? t('receipts.list.noDate'),
                  receipt.totalCents !== null
                    ? `${formatCents(receipt.totalCents, language)} €`
                    : t('receipts.list.noTotal'),
                ];
                return (
                  <AppCard
                    key={receipt.id}
                    testID={`receipt-row-${receipt.id}`}
                    style={styles.card}
                  >
                    <View style={styles.cardHeader}>
                      <View style={styles.cardText}>
                        <AppText variant="itemTitle" testID={`receipt-title-${receipt.id}`}>
                          {receipt.storeName ?? t('receipts.list.storeUnknown')}
                        </AppText>
                        <AppText
                          variant="bodySecondary"
                          color={theme.tokens.textMuted}
                          testID={`receipt-meta-${receipt.id}`}
                        >
                          {metaParts.join(' · ')}
                        </AppText>
                        {receipt.localStatus === 'ERROR' ? (
                          <AppText
                            variant="bodySecondary"
                            color={theme.tokens.dangerText}
                            testID={`receipt-error-reason-${receipt.id}`}
                            accessibilityRole="alert"
                            accessibilityLiveRegion="polite"
                          >
                            {t(receiptErrorReasonKey(receipt.errorReason))}
                          </AppText>
                        ) : null}
                      </View>
                      <Badge
                        testID={`receipt-status-${receipt.id}`}
                        labelTestID={`receipt-status-label-${receipt.id}`}
                        label={t(receiptStatusLabelKey(receipt.localStatus))}
                        tone={receiptStatusTone(receipt.localStatus)}
                      />
                    </View>
                    <View style={styles.cardActions}>
                      <PillButton
                        testID={`receipt-open-${receipt.id}`}
                        variant="tonal"
                        compact
                        onPress={() => router.push(`/receipts/${receipt.id}`)}
                      >
                        {t('receipts.list.open')}
                      </PillButton>
                      <PillButton
                        testID={`receipt-delete-${receipt.id}`}
                        variant="dangerText"
                        compact
                        onPress={() => setDeletingId(receipt.id)}
                      >
                        {t('receipts.list.delete')}
                      </PillButton>
                    </View>
                    {deletingId === receipt.id ? (
                      <View style={styles.confirm}>
                        <AppText variant="bodySecondary">
                          {t('receipts.list.deleteConfirmTitle')}
                        </AppText>
                        <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
                          {t('receipts.list.deleteConfirmBody')}
                        </AppText>
                        <View style={styles.cardActions}>
                          <PillButton
                            testID={`receipt-confirm-delete-${receipt.id}`}
                            variant="danger"
                            compact
                            onPress={() => void onDelete(receipt.id)}
                          >
                            {t('receipts.list.confirmDelete')}
                          </PillButton>
                          <PillButton
                            testID={`receipt-cancel-delete-${receipt.id}`}
                            variant="text"
                            compact
                            onPress={() => setDeletingId(null)}
                          >
                            {t('common.cancel')}
                          </PillButton>
                        </View>
                      </View>
                    ) : null}
                  </AppCard>
                );
              })}
            </View>
          )}
        </>
      )}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  card: { gap: spacing.xs },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  cardText: { flex: 1, gap: 2 },
  cardActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xxs },
  confirm: { gap: spacing.xs, paddingTop: spacing.xxs },
});
