import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppIconButton as IconButton } from '@/src/core/ui/AppIconButton';
import { useTranslation } from 'react-i18next';

import { apiErrorKey } from '@/src/core/network/apiError';
import { useIsOnline } from '@/src/core/network/useIsOnline';
import { AppCard } from '@/src/core/ui/AppCard';
import { AppScreen } from '@/src/core/ui/AppScreen';
import { AppText } from '@/src/core/ui/AppText';
import { Badge } from '@/src/core/ui/Badge';
import { FormField } from '@/src/core/ui/FormField';
import { HeroHeader } from '@/src/core/ui/HeroHeader';
import { PillButton } from '@/src/core/ui/PillButton';
import { LoadingState, NoticeBanner } from '@/src/core/ui/StateViews';
import { useAppTheme } from '@/src/core/ui/theme';
import { spacing } from '@/src/core/ui/tokens';
import { useSessionStore } from '@/src/features/auth/data/sessionStore';
import { suggestFoodForProductName } from '@/src/features/catalog/domain/foodSuggestion';
import { listCachedHouseholds } from '@/src/features/household/data/householdRepository';
import { subscribeLocalDataChanges } from '@/src/features/inventory/data/localChangeNotifier';
import { localDateOfInstant } from '@/src/features/inventory/domain/expiry/expiry';
import { locationLabelKey, unitLabelKey } from '@/src/features/inventory/domain/labels';
import { formatMilliToQuantity } from '@/src/features/inventory/domain/quantity';
import { LOCATIONS, UNITS, type Location, type Unit } from '@/src/features/inventory/domain/types';
import { SelectableChip } from '@/src/features/inventory/ui/SelectableChip';
import { expirySourceLabelKey } from '@/src/features/inventory/ui/expiryLabels';
import { ReceiptError, receiptErrorKey } from '@/src/features/receipts/domain/errors';
import {
  receiptErrorReasonKey,
  receiptStatusLabelKey,
  receiptStatusTone,
} from '@/src/features/receipts/domain/labels';
import { formatCents } from '@/src/features/receipts/domain/money';
import {
  formFromReceipt,
  parseReviewFormForDraft,
  recalculateReviewFormExpiries,
  recalculateReviewLineExpiry,
  validateReviewForm,
  type ReceiptReviewForm,
  type ReceiptReviewLineForm,
  type ReviewFormErrors,
} from '@/src/features/receipts/domain/review';
import {
  getAppDatabase,
  getCatalogRepository,
  getInventoryStore,
  getReceiptRepository,
  getReceiptService,
  inventoryContext,
} from '@/src/services';
import type { ReceiptReviewFeedback } from './receiptReviewFeedback';

function resolveParam(value: string | string[] | undefined): string | null {
  const candidate = Array.isArray(value) ? value[0] : value;
  return typeof candidate === 'string' && candidate.length > 0 ? candidate : null;
}

const EMPTY_ERRORS: ReviewFormErrors = { lineErrors: {} };

export default function ReceiptReviewScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const theme = useAppTheme();
  const isOnline = useIsOnline();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const receiptId = resolveParam(params.id);

  const activeHouseholdId = useSessionStore((state) => state.activeHouseholdId);
  const repository = getReceiptRepository();
  const service = getReceiptService();
  const inventoryStore = getInventoryStore();
  const catalog = getCatalogRepository();

  const [refreshToken, setRefreshToken] = useState(0);
  const [feedback, setFeedback] = useState<ReceiptReviewFeedback | null>(null);
  const [saving, setSaving] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const dirtyRef = useRef(false);
  const statusRef = useRef<string | null>(null);
  const autoAttemptRef = useRef<string | null>(null);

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

  const receipt = useMemo(() => {
    if (!activeHouseholdId || !receiptId) {
      return null;
    }
    void refreshToken;
    return repository.getReceipt(activeHouseholdId, receiptId);
  }, [activeHouseholdId, receiptId, refreshToken, repository]);

  const lines = useMemo(() => {
    if (!receiptId) {
      return [];
    }
    void refreshToken;
    return repository.listLines(receiptId);
  }, [receiptId, refreshToken, repository]);

  const stores = useMemo(() => {
    if (!activeHouseholdId) {
      return [];
    }
    void refreshToken;
    return repository.listStores(activeHouseholdId);
  }, [activeHouseholdId, refreshToken, repository]);

  const products = useMemo(() => {
    if (!activeHouseholdId) {
      return [];
    }
    void refreshToken;
    return inventoryStore.listProducts(activeHouseholdId);
  }, [activeHouseholdId, inventoryStore, refreshToken]);

  const nowIso = useMemo(() => {
    void refreshToken;
    void receiptId;
    return inventoryContext.now();
  }, [receiptId, refreshToken]);

  const today = household ? localDateOfInstant(nowIso, household.timezone) : nowIso.slice(0, 10);
  const expiryContext = useMemo(
    () => ({
      nowIso,
      timezone: household?.timezone ?? 'UTC',
      products,
      catalog,
    }),
    [catalog, household?.timezone, nowIso, products],
  );
  const reviewContext = useMemo(() => ({ ...expiryContext, today }), [expiryContext, today]);
  const [form, setForm] = useState<ReceiptReviewForm | null>(() =>
    receipt && receipt.localStatus === 'PENDING_REVIEW'
      ? formFromReceipt(receipt, lines, expiryContext)
      : null,
  );

  useEffect(() => {
    statusRef.current = receipt?.localStatus ?? null;
  }, [receipt?.localStatus]);

  useEffect(
    () =>
      subscribeLocalDataChanges((changedHouseholdId) => {
        if (changedHouseholdId !== activeHouseholdId || !receiptId) {
          return;
        }
        const latest = repository.getReceipt(activeHouseholdId, receiptId);
        if (
          latest &&
          latest.localStatus === 'PENDING_REVIEW' &&
          statusRef.current === 'PENDING_PARSE'
        ) {
          setForm(formFromReceipt(latest, repository.listLines(receiptId), expiryContext));
          dirtyRef.current = false;
        }
        reload();
      }),
    [activeHouseholdId, expiryContext, receiptId, reload, repository],
  );

  useEffect(() => {
    if (
      !receipt ||
      receipt.localStatus !== 'PENDING_PARSE' ||
      !isOnline ||
      autoAttemptRef.current === receipt.id
    ) {
      return undefined;
    }
    const timer = setTimeout(() => {
      autoAttemptRef.current = receipt.id;
      setRetrying(true);
      void service
        .processDraft(activeHouseholdId!, receipt.id)
        .then((updated) => {
          if (updated.localStatus === 'PENDING_REVIEW') {
            setForm(formFromReceipt(updated, repository.listLines(receipt.id), expiryContext));
            dirtyRef.current = false;
          }
        })
        .catch(() => undefined)
        .finally(() => {
          setRetrying(false);
          reload();
        });
    }, 0);
    return () => clearTimeout(timer);
  }, [activeHouseholdId, expiryContext, isOnline, receipt, reload, repository, service]);

  const validation = useMemo(
    () => (form ? validateReviewForm(form, reviewContext) : { valid: false, errors: EMPTY_ERRORS }),
    [form, reviewContext],
  );

  if (!activeHouseholdId || !household) {
    return <Redirect href="/households" />;
  }

  if (!receiptId || !receipt) {
    return (
      <AppScreen
        testID="receipt-review"
        header={
          <HeroHeader
            title={t('receipts.review.notFoundTitle')}
            actions={
              <IconButton
                testID="receipt-review-back"
                icon="arrow-left"
                iconColor={theme.tokens.onPrimary}
                accessibilityLabel={t('receipts.back')}
                onPress={() => router.back()}
              />
            }
          />
        }
      >
        <AppCard>
          <AppText variant="body" color={theme.tokens.textMuted}>
            {t('receipts.review.notFoundBody')}
          </AppText>
        </AppCard>
      </AppScreen>
    );
  }

  const updateForm = (updater: (previous: ReceiptReviewForm) => ReceiptReviewForm) => {
    dirtyRef.current = true;
    setFeedback(null);
    setForm((previous) => (previous ? updater(previous) : previous));
  };

  const updateLine = (
    lineId: string,
    updater: (line: ReceiptReviewLineForm) => ReceiptReviewLineForm,
  ) => {
    updateForm((previous) => ({
      ...previous,
      lines: previous.lines.map((line) =>
        line.id === lineId
          ? recalculateReviewLineExpiry(updater(line), previous.purchasedAt, expiryContext)
          : line,
      ),
    }));
  };

  const onStoreSelect = (storeId: string | null) => {
    if (storeId !== null) {
      const store = stores.find((candidate) => candidate.id === storeId);
      updateForm((previous) => ({
        ...previous,
        storeId,
        storeName: store?.name ?? previous.storeName,
      }));
    } else {
      updateForm((previous) => ({
        ...previous,
        storeId: null,
        storeName: previous.storeId === null ? previous.storeName : '',
      }));
    }
  };

  const onPurchasedAtChange = (value: string) => {
    updateForm((previous) =>
      recalculateReviewFormExpiries({ ...previous, purchasedAt: value }, expiryContext),
    );
  };

  const onLineNameChange = (lineId: string, value: string) => {
    updateLine(lineId, (line) => {
      if (line.newProductId === null) {
        return { ...line, parsedName: value };
      }
      const suggestion = suggestFoodForProductName(catalog.listFoods(), value);
      return {
        ...line,
        parsedName: value,
        newProductCatalogFoodId: suggestion?.id ?? null,
        newProductFoodGroup: suggestion?.foodGroup ?? null,
      };
    });
  };

  const onSelectProduct = (lineId: string, productId: string | null) => {
    updateLine(lineId, (line) => {
      if (productId !== null) {
        return {
          ...line,
          matchedProductId: productId,
          newProductId: null,
          newProductCatalogFoodId: null,
          newProductFoodGroup: null,
        };
      }
      const newProductId = line.newProductId ?? inventoryContext.newId();
      const suggestion = suggestFoodForProductName(catalog.listFoods(), line.parsedName);
      return {
        ...line,
        matchedProductId: null,
        newProductId,
        newProductCatalogFoodId: suggestion?.id ?? null,
        newProductFoodGroup: suggestion?.foodGroup ?? null,
      };
    });
  };

  const onAddLine = () => {
    const id = inventoryContext.newId();
    updateForm((previous) => ({
      ...previous,
      lines: [
        ...previous.lines,
        {
          id,
          rawText: null,
          parsedName: '',
          quantity: '1',
          unit: 'UNIT',
          unitPrice: '',
          totalPrice: '',
          matchedProductId: null,
          newProductId: null,
          newProductCatalogFoodId: null,
          newProductFoodGroup: null,
          location: 'PANTRY',
          printedExpiry: '',
          expiresOn: '',
          expirySource: null,
        },
      ],
    }));
  };

  const onRemoveLine = (lineId: string) => {
    updateForm((previous) => ({
      ...previous,
      lines: previous.lines.filter((line) => line.id !== lineId),
    }));
  };

  const applySaveResult = (result: Awaited<ReturnType<typeof service.saveReviewDraft>>) => {
    dirtyRef.current = false;
    setForm(formFromReceipt(result.receipt, result.lines, expiryContext));
    if (result.error) {
      setFeedback({
        tone: 'warning',
        key: 'receipts.review.savedLocalOnly',
      });
    } else if (result.synced) {
      setFeedback({ tone: 'success', key: 'receipts.review.saved' });
    } else {
      setFeedback({ tone: 'info', key: 'receipts.review.savedOffline' });
    }
    reload();
  };

  const saveForm = async () => {
    if (!form || saving) {
      return;
    }
    const parsed = parseReviewFormForDraft(form);
    if (!parsed.draft) {
      setFeedback({ tone: 'danger', key: 'receipts.validation.checkFields' });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const result = await service.saveReviewDraft(activeHouseholdId, receipt.id, parsed.draft);
      applySaveResult(result);
    } catch (error) {
      if (error instanceof ReceiptError) {
        setFeedback({ tone: 'danger', key: receiptErrorKey(error) });
      } else {
        setFeedback({ tone: 'danger', key: apiErrorKey(error) });
      }
    } finally {
      setSaving(false);
    }
  };

  const onConfirm = async () => {
    if (!form || saving) {
      return;
    }
    const parsed = parseReviewFormForDraft(form);
    if (!parsed.draft) {
      setFeedback({ tone: 'danger', key: 'receipts.validation.checkFields' });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const result = await service.confirmReceipt(activeHouseholdId, receipt.id, parsed.draft);
      dirtyRef.current = false;
      if (result.receipt.localStatus === 'CONFIRMED') {
        setFeedback({ tone: 'success', key: 'receipts.review.confirmed' });
      } else if (result.receipt.localStatus === 'CONFIRM_PENDING') {
        setFeedback({
          tone: 'info',
          key: isOnline
            ? 'receipts.review.confirmPending'
            : 'receipts.review.confirmPendingOffline',
        });
      } else if (result.receipt.localStatus === 'ERROR') {
        setFeedback({
          tone: 'danger',
          key: receiptErrorReasonKey(result.receipt.errorReason),
        });
      }
      reload();
    } catch (error) {
      if (error instanceof ReceiptError) {
        setFeedback({ tone: 'danger', key: receiptErrorKey(error) });
      } else {
        setFeedback({ tone: 'danger', key: apiErrorKey(error) });
      }
    } finally {
      setSaving(false);
    }
  };

  const onRetryConfirm = async () => {
    if (retrying) {
      return;
    }
    setRetrying(true);
    try {
      const updated = await service.retryConfirmation(activeHouseholdId, receipt.id);
      if (updated.localStatus === 'CONFIRMED') {
        setFeedback({ tone: 'success', key: 'receipts.review.confirmed' });
      } else if (updated.localStatus === 'ERROR') {
        setFeedback({
          tone: 'danger',
          key: receiptErrorReasonKey(updated.errorReason),
        });
      } else {
        setFeedback({
          tone: 'info',
          key: isOnline
            ? 'receipts.review.confirmPending'
            : 'receipts.review.confirmPendingOffline',
        });
      }
      reload();
    } catch (error) {
      setFeedback({
        tone: 'danger',
        key: error instanceof ReceiptError ? receiptErrorKey(error) : apiErrorKey(error),
      });
    } finally {
      setRetrying(false);
    }
  };

  const onRetryParse = async () => {
    if (retrying) {
      return;
    }
    setRetrying(true);
    try {
      const updated = await service.processDraft(activeHouseholdId, receipt.id);
      if (updated.localStatus === 'PENDING_REVIEW') {
        setForm(formFromReceipt(updated, repository.listLines(receipt.id), expiryContext));
        dirtyRef.current = false;
      }
      reload();
    } catch (error) {
      setFeedback({
        tone: 'danger',
        key: error instanceof ReceiptError ? receiptErrorKey(error) : apiErrorKey(error),
      });
    } finally {
      setRetrying(false);
    }
  };

  const onDelete = async () => {
    if (deleting) {
      return;
    }
    setDeleting(true);
    try {
      await service.deleteReceipt(activeHouseholdId, receipt.id);
      setDeleteOpen(false);
      router.replace('/receipts');
    } catch (error) {
      setDeleteOpen(false);
      setFeedback({
        tone: 'danger',
        key: error instanceof ReceiptError ? receiptErrorKey(error) : apiErrorKey(error),
      });
    } finally {
      setDeleting(false);
    }
  };

  const rawTextCard = (
    <AppCard testID="receipt-raw-text-card">
      <AppText variant="sectionTitle">{t('receipts.review.rawTextTitle')}</AppText>
      <AppText testID="receipt-raw-text" variant="bodySecondary" color={theme.tokens.textMuted}>
        {receipt.rawOcrText}
      </AppText>
    </AppCard>
  );

  const header = (
    <HeroHeader
      title={t('receipts.review.title')}
      subtitle={receipt.storeName ?? t('receipts.list.storeUnknown')}
      actions={
        <IconButton
          testID="receipt-review-back"
          icon="arrow-left"
          iconColor={theme.tokens.onPrimary}
          accessibilityLabel={t('receipts.back')}
          onPress={() => router.back()}
        />
      }
    >
      <Badge
        testID="receipt-review-status"
        labelTestID="receipt-review-status-label"
        label={t(receiptStatusLabelKey(receipt.localStatus))}
        tone={receiptStatusTone(receipt.localStatus)}
      />
    </HeroHeader>
  );

  if (receipt.localStatus === 'PENDING_PARSE') {
    return (
      <AppScreen testID="receipt-review" header={header}>
        {!isOnline ? (
          <NoticeBanner
            tone="info"
            testID="receipt-review-offline-notice"
            message={t('receipts.review.offlineNotice')}
          />
        ) : null}
        <AppCard testID="receipt-review-pending">
          <AppText variant="sectionTitle">{t('receipts.review.pendingParseTitle')}</AppText>
          <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
            {t('receipts.review.pendingParseBody')}
          </AppText>
          <PillButton
            testID="receipt-review-retry"
            variant="primary"
            onPress={() => void onRetryParse()}
            loading={retrying}
            disabled={retrying}
          >
            {t('receipts.review.retryParse')}
          </PillButton>
        </AppCard>
        {rawTextCard}
      </AppScreen>
    );
  }

  if (receipt.localStatus === 'ERROR') {
    return (
      <AppScreen testID="receipt-review" header={header}>
        <AppCard testID="receipt-review-error">
          <AppText variant="sectionTitle">{t('receipts.review.errorTitle')}</AppText>
          <AppText
            variant="bodySecondary"
            color={theme.tokens.dangerText}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
          >
            {t(receiptErrorReasonKey(receipt.errorReason))}
          </AppText>
          <PillButton
            testID="receipt-review-delete"
            variant="dangerText"
            onPress={() => setDeleteOpen(true)}
          >
            {t('receipts.list.delete')}
          </PillButton>
          {deleteOpen ? (
            <View style={styles.confirm}>
              <AppText variant="bodySecondary">{t('receipts.list.deleteConfirmTitle')}</AppText>
              <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
                {t('receipts.list.deleteConfirmBody')}
              </AppText>
              <View style={styles.actions}>
                <PillButton
                  testID="receipt-review-confirm-delete"
                  variant="danger"
                  compact
                  onPress={() => void onDelete()}
                  loading={deleting}
                  disabled={deleting}
                >
                  {t('receipts.list.confirmDelete')}
                </PillButton>
                <PillButton
                  testID="receipt-review-cancel-delete"
                  variant="text"
                  compact
                  onPress={() => setDeleteOpen(false)}
                >
                  {t('common.cancel')}
                </PillButton>
              </View>
            </View>
          ) : null}
        </AppCard>
        {rawTextCard}
      </AppScreen>
    );
  }

  const isReadOnly =
    receipt.localStatus === 'CONFIRMED' || receipt.localStatus === 'CONFIRM_PENDING';

  if (isReadOnly) {
    const language = i18n.language ?? 'es';
    const confirmationPending = receipt.localStatus === 'CONFIRM_PENDING';
    return (
      <AppScreen testID="receipt-review" header={header}>
        {confirmationPending && !feedback ? (
          <NoticeBanner
            tone="info"
            testID="receipt-readonly-pending"
            message={t(
              isOnline ? 'receipts.review.confirmPending' : 'receipts.review.confirmPendingOffline',
            )}
          />
        ) : null}
        {feedback ? (
          <NoticeBanner
            tone={feedback.tone}
            testID="receipt-review-feedback"
            message={t(feedback.key)}
          />
        ) : null}
        <AppCard testID="receipt-review-readonly">
          <AppText variant="sectionTitle">{t('receipts.review.ticketData')}</AppText>
          <AppText variant="body" testID="receipt-readonly-store">
            {t('receipts.review.storeLabel')}:{' '}
            {receipt.storeName ?? t('receipts.list.storeUnknown')}
          </AppText>
          <AppText variant="body" testID="receipt-readonly-date">
            {t('receipts.review.dateLabel')}: {receipt.purchasedAt ?? '-'}
          </AppText>
          <AppText variant="body" testID="receipt-readonly-total">
            {t('receipts.review.totalLabel')}:{' '}
            {receipt.totalCents !== null ? `${formatCents(receipt.totalCents, language)} €` : '-'}
          </AppText>
        </AppCard>
        <AppText variant="sectionTitle">{t('receipts.review.linesTitle')}</AppText>
        {lines.map((line) => (
          <AppCard key={line.id} testID={`receipt-readonly-line-${line.id}`}>
            <AppText variant="itemTitle">{line.parsedName}</AppText>
            <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
              {`${formatMilliToQuantity(line.quantityMilli)} ${t(
                unitLabelKey(line.unit),
              )} · ${formatCents(line.totalPriceCents, language)} € · ${t(
                locationLabelKey(line.location),
              )}`}
            </AppText>
            {line.expiresOn ? (
              <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
                {t('receipts.review.expiresLabel')}: {line.expiresOn}
              </AppText>
            ) : null}
          </AppCard>
        ))}
        {confirmationPending ? (
          <PillButton
            testID="receipt-confirm-retry"
            variant="primary"
            onPress={() => void onRetryConfirm()}
            loading={retrying}
            disabled={retrying}
          >
            {t('receipts.review.retryConfirm')}
          </PillButton>
        ) : null}
        {rawTextCard}
      </AppScreen>
    );
  }

  if (!form) {
    return (
      <AppScreen testID="receipt-review" header={header}>
        <LoadingState testID="receipt-review-loading" label={t('common.loading')} />
      </AppScreen>
    );
  }

  const errors: ReviewFormErrors = validation.errors;

  const renderLine = (line: ReceiptReviewLineForm, index: number) => {
    const lineErrors = errors.lineErrors[line.id] ?? {};
    const catalogFood = line.newProductCatalogFoodId
      ? catalog.getFood(line.newProductCatalogFoodId)
      : null;
    return (
      <AppCard key={line.id} testID={`receipt-line-${line.id}`}>
        <AppText variant="sectionTitle">
          {t('receipts.review.lineTitle', { number: index + 1 })}
        </AppText>
        <FormField
          testID={`receipt-line-${line.id}-name`}
          label={t('receipts.review.lineNameLabel')}
          value={line.parsedName}
          onChangeText={(value) => onLineNameChange(line.id, value)}
          errorText={lineErrors.parsedName ? t(lineErrors.parsedName) : null}
          errorTestID={`receipt-line-${line.id}-name-error`}
        />
        <FormField
          testID={`receipt-line-${line.id}-quantity`}
          label={t('receipts.review.quantityLabel')}
          value={line.quantity}
          onChangeText={(value) =>
            updateLine(line.id, (current) => ({ ...current, quantity: value }))
          }
          keyboardType="decimal-pad"
          errorText={lineErrors.quantity ? t(lineErrors.quantity) : null}
          errorTestID={`receipt-line-${line.id}-quantity-error`}
        />
        <AppText variant="sectionTitle">{t('receipts.review.unitLabel')}</AppText>
        <View style={styles.chips}>
          {UNITS.map((unit: Unit) => (
            <SelectableChip
              key={unit}
              testID={`receipt-line-${line.id}-unit-${unit}`}
              label={t(unitLabelKey(unit))}
              selected={line.unit === unit}
              onPress={() => updateLine(line.id, (current) => ({ ...current, unit }))}
            />
          ))}
        </View>
        {lineErrors.unit ? (
          <AppText
            variant="bodySecondary"
            color={theme.tokens.dangerText}
            testID={`receipt-line-${line.id}-unit-error`}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
          >
            {t(lineErrors.unit)}
          </AppText>
        ) : null}
        <View style={styles.priceRow}>
          <FormField
            testID={`receipt-line-${line.id}-total-price`}
            label={t('receipts.review.totalPriceLabel')}
            value={line.totalPrice}
            onChangeText={(value) =>
              updateLine(line.id, (current) => ({ ...current, totalPrice: value }))
            }
            keyboardType="decimal-pad"
            containerStyle={styles.priceField}
            errorText={lineErrors.totalPrice ? t(lineErrors.totalPrice) : null}
            errorTestID={`receipt-line-${line.id}-total-price-error`}
          />
          <FormField
            testID={`receipt-line-${line.id}-unit-price`}
            label={t('receipts.review.unitPriceLabel')}
            value={line.unitPrice}
            onChangeText={(value) =>
              updateLine(line.id, (current) => ({ ...current, unitPrice: value }))
            }
            keyboardType="decimal-pad"
            containerStyle={styles.priceField}
            errorText={lineErrors.unitPrice ? t(lineErrors.unitPrice) : null}
            errorTestID={`receipt-line-${line.id}-unit-price-error`}
          />
        </View>

        <AppText variant="sectionTitle">{t('receipts.review.productLabel')}</AppText>
        <View style={styles.chips}>
          {products.map((product) => (
            <SelectableChip
              key={product.id}
              testID={`receipt-line-${line.id}-product-${product.id}`}
              label={product.name}
              selected={line.matchedProductId === product.id}
              onPress={() => onSelectProduct(line.id, product.id)}
            />
          ))}
          <SelectableChip
            testID={`receipt-line-${line.id}-product-new`}
            label={t('receipts.review.newProduct')}
            selected={line.newProductId !== null && line.matchedProductId === null}
            onPress={() => onSelectProduct(line.id, null)}
          />
        </View>
        {lineErrors.product ? (
          <AppText
            variant="bodySecondary"
            color={theme.tokens.dangerText}
            testID={`receipt-line-${line.id}-product-error`}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
          >
            {t(lineErrors.product)}
          </AppText>
        ) : null}
        {line.newProductId !== null && line.matchedProductId === null ? (
          <AppText
            variant="bodySecondary"
            color={theme.tokens.textMuted}
            testID={`receipt-line-${line.id}-new-product-hint`}
          >
            {catalogFood
              ? t('receipts.review.newProductCatalog', {
                  food: i18n.language.startsWith('en') ? catalogFood.nameEn : catalogFood.nameEs,
                })
              : t('receipts.review.newProductHint', {
                  unit: t(unitLabelKey(line.unit)),
                })}
          </AppText>
        ) : null}

        <AppText variant="sectionTitle">{t('receipts.review.locationLabel')}</AppText>
        <View style={styles.chips}>
          {LOCATIONS.map((location: Location) => (
            <SelectableChip
              key={location}
              testID={`receipt-line-${line.id}-location-${location}`}
              label={t(locationLabelKey(location))}
              selected={line.location === location}
              onPress={() => updateLine(line.id, (current) => ({ ...current, location }))}
            />
          ))}
        </View>
        {lineErrors.location ? (
          <AppText
            variant="bodySecondary"
            color={theme.tokens.dangerText}
            testID={`receipt-line-${line.id}-location-error`}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
          >
            {t(lineErrors.location)}
          </AppText>
        ) : null}

        <FormField
          testID={`receipt-line-${line.id}-printed-expiry`}
          label={t('receipts.review.printedExpiryLabel')}
          placeholder={t('receipts.review.datePlaceholder')}
          value={line.printedExpiry}
          onChangeText={(value) =>
            updateLine(line.id, (current) => ({ ...current, printedExpiry: value }))
          }
          autoCapitalize="none"
          autoCorrect={false}
          errorText={lineErrors.printedExpiry ? t(lineErrors.printedExpiry) : null}
          errorTestID={`receipt-line-${line.id}-printed-expiry-error`}
        />
        <FormField
          testID={`receipt-line-${line.id}-expires-on`}
          label={t('receipts.review.expiresLabel')}
          placeholder={t('receipts.review.datePlaceholder')}
          value={line.expiresOn}
          onChangeText={(value) =>
            updateLine(line.id, (current) =>
              value.trim().length > 0
                ? { ...current, expiresOn: value, expirySource: 'USER' }
                : { ...current, expiresOn: '', expirySource: null },
            )
          }
          autoCapitalize="none"
          autoCorrect={false}
          errorText={lineErrors.expiresOn ? t(lineErrors.expiresOn) : null}
          errorTestID={`receipt-line-${line.id}-expires-on-error`}
        />
        {line.expirySource ? (
          <AppText
            variant="bodySecondary"
            color={theme.tokens.textMuted}
            testID={`receipt-line-${line.id}-expiry-origin`}
          >
            {t('inventory.item.expiryOriginLabel')}: {t(expirySourceLabelKey(line.expirySource))}
          </AppText>
        ) : null}
        {line.expirySource === 'USER' ? (
          <PillButton
            testID={`receipt-line-${line.id}-expiry-recalc`}
            variant="text"
            compact
            onPress={() =>
              updateLine(line.id, (current) => ({
                ...current,
                expiresOn: '',
                expirySource: null,
              }))
            }
          >
            {t('receipts.review.recalculateExpiry')}
          </PillButton>
        ) : null}

        <PillButton
          testID={`receipt-line-${line.id}-remove`}
          variant="dangerText"
          compact
          onPress={() => onRemoveLine(line.id)}
        >
          {t('receipts.review.removeLine')}
        </PillButton>
      </AppCard>
    );
  };

  return (
    <AppScreen testID="receipt-review" header={header}>
      {!isOnline ? (
        <NoticeBanner
          tone="info"
          testID="receipt-review-offline-notice"
          message={t('receipts.review.offlineNotice')}
        />
      ) : null}
      {feedback ? (
        <NoticeBanner
          tone={feedback.tone}
          testID="receipt-review-feedback"
          message={t(feedback.key)}
        />
      ) : null}

      <AppCard testID="receipt-review-ticket-card">
        <AppText variant="sectionTitle">{t('receipts.review.ticketData')}</AppText>

        <AppText variant="sectionTitle">{t('receipts.review.storeLabel')}</AppText>
        <View style={styles.chips}>
          {stores.map((store) => (
            <SelectableChip
              key={store.id}
              testID={`receipt-store-${store.id}`}
              label={store.name}
              selected={form.storeId === store.id}
              onPress={() => onStoreSelect(store.id)}
            />
          ))}
          <SelectableChip
            testID="receipt-store-new"
            label={t('receipts.review.storeNew')}
            selected={form.storeId === null}
            onPress={() => onStoreSelect(null)}
          />
        </View>
        {form.storeId === null ? (
          <FormField
            testID="receipt-store-name"
            label={t('receipts.review.storeNameLabel')}
            value={form.storeName}
            onChangeText={(value) => updateForm((previous) => ({ ...previous, storeName: value }))}
            errorText={errors.store ? t(errors.store) : null}
            errorTestID="receipt-store-name-error"
          />
        ) : errors.store ? (
          <AppText
            variant="bodySecondary"
            color={theme.tokens.dangerText}
            testID="receipt-store-error"
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
          >
            {t(errors.store)}
          </AppText>
        ) : null}

        <FormField
          testID="receipt-purchased-at"
          label={t('receipts.review.dateLabel')}
          placeholder={t('receipts.review.datePlaceholder')}
          value={form.purchasedAt}
          onChangeText={onPurchasedAtChange}
          autoCapitalize="none"
          autoCorrect={false}
          errorText={errors.purchasedAt ? t(errors.purchasedAt) : null}
          errorTestID="receipt-purchased-at-error"
        />
        <FormField
          testID="receipt-total"
          label={t('receipts.review.totalLabel')}
          value={form.total}
          onChangeText={(value) => updateForm((previous) => ({ ...previous, total: value }))}
          keyboardType="decimal-pad"
          errorText={errors.total ? t(errors.total) : null}
          errorTestID="receipt-total-error"
        />
      </AppCard>

      <AppText variant="sectionTitle">{t('receipts.review.linesTitle')}</AppText>
      {errors.lines ? (
        <AppText
          variant="bodySecondary"
          color={theme.tokens.dangerText}
          testID="receipt-lines-error"
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
        >
          {t(errors.lines)}
        </AppText>
      ) : null}
      {form.lines.map(renderLine)}
      <PillButton
        testID="receipt-add-line"
        variant="outline"
        icon="plus"
        onPress={onAddLine}
        disabled={saving}
      >
        {t('receipts.review.addLine')}
      </PillButton>

      <AppCard>
        <PillButton
          testID="receipt-save"
          variant="tonal"
          onPress={() => void saveForm()}
          loading={saving}
          disabled={saving}
        >
          {saving ? t('receipts.review.saving') : t('receipts.review.saveDraft')}
        </PillButton>
        <PillButton
          testID="receipt-confirm"
          variant="primary"
          onPress={() => void onConfirm()}
          loading={saving}
          disabled={!validation.valid || saving}
        >
          {saving ? t('receipts.review.saving') : t('receipts.review.confirm')}
        </PillButton>
        {!validation.valid ? (
          <AppText
            variant="bodySecondary"
            color={theme.tokens.textMuted}
            testID="receipt-confirm-blocked"
          >
            {t('receipts.review.confirmBlocked')}
          </AppText>
        ) : null}
        <PillButton
          testID="receipt-review-delete"
          variant="dangerText"
          onPress={() => setDeleteOpen(true)}
          disabled={saving || deleting}
        >
          {t('receipts.list.delete')}
        </PillButton>
        {deleteOpen ? (
          <View style={styles.confirm}>
            <AppText variant="bodySecondary">{t('receipts.list.deleteConfirmTitle')}</AppText>
            <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
              {t('receipts.list.deleteConfirmBody')}
            </AppText>
            <View style={styles.actions}>
              <PillButton
                testID="receipt-review-confirm-delete"
                variant="danger"
                compact
                onPress={() => void onDelete()}
                loading={deleting}
                disabled={deleting}
              >
                {t('receipts.list.confirmDelete')}
              </PillButton>
              <PillButton
                testID="receipt-review-cancel-delete"
                variant="text"
                compact
                onPress={() => setDeleteOpen(false)}
              >
                {t('common.cancel')}
              </PillButton>
            </View>
          </View>
        ) : null}
      </AppCard>

      {rawTextCard}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  priceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  priceField: { flex: 1, minWidth: 120 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xxs },
  confirm: { gap: spacing.xs, paddingTop: spacing.xxs },
});
