import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppIconButton as IconButton } from '@/src/core/ui/AppIconButton';
import { useTranslation } from 'react-i18next';

import { AppCard } from '@/src/core/ui/AppCard';
import { AppScreen } from '@/src/core/ui/AppScreen';
import { AppText } from '@/src/core/ui/AppText';
import { ExpiryCallout, type ExpiryCalloutTone } from '@/src/core/ui/ExpiryCallout';
import { FormField } from '@/src/core/ui/FormField';
import { HeroHeader } from '@/src/core/ui/HeroHeader';
import { PillButton } from '@/src/core/ui/PillButton';
import { NoticeBanner } from '@/src/core/ui/StateViews';
import { useAppTheme } from '@/src/core/ui/theme';
import { spacing } from '@/src/core/ui/tokens';
import { useSessionStore } from '@/src/features/auth/data/sessionStore';
import type { FoodCatalogEntry, FoodGroup } from '@/src/features/catalog/domain/catalog';
import { isFoodGroup } from '@/src/features/catalog/domain/catalog';
import { suggestFoodForProductName } from '@/src/features/catalog/domain/foodSuggestion';
import { listCachedHouseholds } from '@/src/features/household/data/householdRepository';
import { inventoryErrorKey } from '@/src/features/inventory/domain/errors';
import {
  calculateExpiry,
  describeExpiry,
  isValidIsoCalendarDate,
  type ExpiryCalculation,
} from '@/src/features/inventory/domain/expiry/expiry';
import {
  kindLabelKey,
  locationLabelKey,
  stateLabelKey,
  unitLabelKey,
} from '@/src/features/inventory/domain/labels';
import { formatMilliToQuantity } from '@/src/features/inventory/domain/quantity';
import {
  ITEM_KINDS,
  ITEM_STATES,
  LOCATIONS,
  UNITS,
  isUnit,
  type ExpirySource,
  type InventoryItem,
  type ItemKind,
  type ItemState,
  type Location,
  type Product,
  type Unit,
} from '@/src/features/inventory/domain/types';
import {
  consumeItem,
  createItem,
  deleteItem,
  discardItem,
  moveItem,
  openItem,
  thawItem,
  updateItem,
} from '@/src/features/inventory/domain/useCases';
import {
  buildItemDetailsInput,
  hasFormErrors,
  validateDiscardReason,
  validateItemForm,
  validateQuantityToUse,
  type ItemFormField,
  type ItemFormValues,
} from '@/src/features/inventory/domain/validation';
import { CatalogFoodPicker } from '@/src/features/inventory/ui/CatalogFoodPicker';
import { FoodGroupPicker } from '@/src/features/inventory/ui/FoodGroupPicker';
import { SelectableChip } from '@/src/features/inventory/ui/SelectableChip';
import { expiryBadgeText, expirySourceLabelKey } from '@/src/features/inventory/ui/expiryLabels';
import { useInventoryUiStore } from '@/src/features/inventory/ui/inventoryUiStore';
import {
  getAppDatabase,
  getCatalogRepository,
  getInventoryStore,
  inventoryContext,
} from '@/src/services';

function resolveParam(value: string | string[] | undefined): string | null {
  const candidate = Array.isArray(value) ? value[0] : value;
  return typeof candidate === 'string' && candidate.length > 0 ? candidate : null;
}

type ItemRouteParams = {
  id?: string;
  productId?: string;
  name?: string;
  barcode?: string;
  unit?: string;
  catalogFoodId?: string;
  foodGroup?: string;
  notice?: string;
};

const SCANNER_NOTICES = ['not_found', 'offline', 'unavailable'] as const;
type ScannerNotice = (typeof SCANNER_NOTICES)[number];

interface ScannerPrefill {
  productId: string | null;
  name: string;
  barcode: string;
  unit: Unit | null;
  catalogFoodId: string | null;
  foodGroup: FoodGroup | null;
  notice: ScannerNotice | null;
}

function parseScannerPrefill(params: ItemRouteParams): ScannerPrefill {
  const notice = resolveParam(params.notice);
  const foodGroup = resolveParam(params.foodGroup);
  return {
    productId: resolveParam(params.productId),
    name: resolveParam(params.name) ?? '',
    barcode: resolveParam(params.barcode) ?? '',
    unit: isUnit(resolveParam(params.unit)) ? (resolveParam(params.unit) as Unit) : null,
    catalogFoodId: resolveParam(params.catalogFoodId),
    foodGroup: isFoodGroup(foodGroup) ? foodGroup : null,
    notice:
      notice !== null && (SCANNER_NOTICES as readonly string[]).includes(notice)
        ? (notice as ScannerNotice)
        : null,
  };
}

function buildInitialValues(
  item: InventoryItem | null,
  prefill: ScannerPrefill,
  products: readonly Product[],
): ItemFormValues {
  if (!item) {
    if (prefill.productId !== null) {
      const prefilledProduct = products.find(
        (product) => product.id === prefill.productId && product.deletedAt === null,
      );
      if (prefilledProduct) {
        return {
          kind: 'INGREDIENT',
          productId: prefilledProduct.id,
          newProductName: '',
          newProductBarcode: '',
          newProductCatalogFoodId: null,
          newProductFoodGroup: null,
          quantity: '',
          unit: prefilledProduct.defaultUnit,
          state: 'SEALED',
          purchasedOn: '',
          printedExpiry: '',
          expiresOn: '',
          recipeRef: '',
          portions: '',
        };
      }
    }
    return {
      kind: 'INGREDIENT',
      productId: null,
      newProductName: prefill.name,
      newProductBarcode: prefill.barcode,
      newProductCatalogFoodId: prefill.catalogFoodId,
      newProductFoodGroup: prefill.foodGroup,
      quantity: '',
      unit: prefill.unit ?? 'UNIT',
      state: 'SEALED',
      purchasedOn: '',
      printedExpiry: '',
      expiresOn: '',
      recipeRef: '',
      portions: '',
    };
  }
  return {
    kind: item.kind,
    productId: item.productId,
    newProductName: '',
    newProductBarcode: '',
    newProductCatalogFoodId: null,
    newProductFoodGroup: null,
    quantity: formatMilliToQuantity(item.quantityMilli),
    unit: item.unit,
    state: item.state,
    purchasedOn: item.purchasedOn ?? '',
    printedExpiry: item.printedExpiry ?? '',
    expiresOn: item.expiresOn ?? '',
    recipeRef: item.recipeRef ?? '',
    portions: item.portions !== null ? String(item.portions) : '',
  };
}

interface ItemFormProps {
  mode: 'create' | 'edit';
}

function ItemForm({ mode }: ItemFormProps) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const theme = useAppTheme();
  const params = useLocalSearchParams<{
    id?: string;
    productId?: string;
    name?: string;
    barcode?: string;
    unit?: string;
    catalogFoodId?: string;
    foodGroup?: string;
    notice?: string;
  }>();
  const prefill = parseScannerPrefill(params);

  const activeHouseholdId = useSessionStore((state) => state.activeHouseholdId);
  const routeLocation = useInventoryUiStore((state) => state.location);
  const setUiLocation = useInventoryUiStore((state) => state.setLocation);

  const itemId = resolveParam(params.id);
  const store = getInventoryStore();

  const household = useMemo(() => {
    if (!activeHouseholdId) {
      return null;
    }
    return (
      listCachedHouseholds(getAppDatabase()).find((item) => item.id === activeHouseholdId) ?? null
    );
  }, [activeHouseholdId]);

  const products = useMemo(
    () => (activeHouseholdId ? store.listProducts(activeHouseholdId) : []),
    [activeHouseholdId, store],
  );

  const [itemVersion, setItemVersion] = useState(0);
  const existingItem = useMemo(() => {
    void itemVersion;
    if (mode !== 'edit' || !activeHouseholdId || !itemId) {
      return null;
    }
    return store.getItem(activeHouseholdId, itemId);
  }, [mode, activeHouseholdId, itemId, store, itemVersion]);

  const itemMissing = mode === 'edit' && (existingItem === null || existingItem.deletedAt !== null);
  const itemLocation: Location = existingItem?.location ?? routeLocation;

  const prefilledExistingProduct =
    prefill.productId !== null
      ? (products.find(
          (product) => product.id === prefill.productId && product.deletedAt === null,
        ) ?? null)
      : null;

  const [values, setValues] = useState<ItemFormValues>(() =>
    buildInitialValues(existingItem, prefill, products),
  );
  const [expiryTouched, setExpiryTouched] = useState<boolean>(
    () => existingItem?.expirySource === 'USER',
  );
  const [newCatalogMode, setNewCatalogMode] = useState<'auto' | 'manual'>(() =>
    existingItem
      ? 'manual'
      : prefill.catalogFoodId !== null || prefilledExistingProduct !== null
        ? 'manual'
        : 'auto',
  );
  const scanNotice = mode === 'create' ? prefill.notice : null;
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<ItemFormField, string>>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const [deletingOpen, setDeletingOpen] = useState(false);
  const [consumeOpen, setConsumeOpen] = useState(false);
  const [consumeQuantity, setConsumeQuantity] = useState('');
  const [consumeError, setConsumeError] = useState<string | null>(null);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [discardQuantity, setDiscardQuantity] = useState('');
  const [discardReason, setDiscardReason] = useState('');
  const [discardQuantityError, setDiscardQuantityError] = useState<string | null>(null);
  const [discardReasonError, setDiscardReasonError] = useState<string | null>(null);

  const updateField = <K extends keyof ItemFormValues>(
    key: K,
    value: ItemFormValues[K],
    errorField?: ItemFormField,
  ) => {
    setValues((previous) => ({ ...previous, [key]: value }));
    if (errorField) {
      setFieldErrors((previous) => ({ ...previous, [errorField]: undefined }));
    }
    setSubmitError(null);
  };

  if (!activeHouseholdId || !household) {
    return <Redirect href="/households" />;
  }

  if (itemMissing) {
    return (
      <AppScreen
        header={
          <HeroHeader
            title={t('inventory.item.notFoundTitle')}
            actions={
              <IconButton
                testID="item-back"
                icon="arrow-left"
                iconColor={theme.tokens.onPrimary}
                accessibilityLabel={t('inventory.item.back')}
                onPress={() => router.back()}
              />
            }
          />
        }
      >
        <AppCard>
          <AppText variant="body" color={theme.tokens.textMuted}>
            {t('inventory.item.notFoundBody')}
          </AppText>
        </AppCard>
      </AppScreen>
    );
  }

  const nowIso = inventoryContext.now();
  const previewExpiry: ExpiryCalculation = (() => {
    let catalogFoodId: string | null = null;
    let foodGroup: FoodGroup | null = null;
    if (values.kind === 'INGREDIENT') {
      if (values.productId !== null) {
        const product = products.find((candidate) => candidate.id === values.productId);
        catalogFoodId = product?.catalogFoodId ?? null;
        foodGroup = product?.foodGroup ?? null;
      } else {
        catalogFoodId = values.newProductCatalogFoodId ?? null;
        foodGroup = values.newProductFoodGroup ?? null;
      }
    }
    const state = values.state;
    const openedAt = existingItem
      ? (existingItem.openedAt ??
        (existingItem.state !== 'OPENED' && state === 'OPENED' ? nowIso : null))
      : state === 'OPENED'
        ? nowIso
        : null;
    const thawedAt = existingItem
      ? (existingItem.thawedAt ??
        (existingItem.state !== 'THAWED' && state === 'THAWED' ? nowIso : null))
      : state === 'THAWED'
        ? nowIso
        : null;
    const purchasedOnText = values.purchasedOn.trim();
    const printedExpiryText = values.printedExpiry.trim();
    // Mientras se escribe una fecha puede estar incompleta: no se pasa al motor
    // (que exige YYYY-MM-DD válido) hasta que el borrador sea una fecha real.
    const purchasedOn = isValidIsoCalendarDate(purchasedOnText) ? purchasedOnText : null;
    const printedExpiry = isValidIsoCalendarDate(printedExpiryText) ? printedExpiryText : null;
    return calculateExpiry(
      {
        kind: values.kind,
        state,
        location: itemLocation,
        catalogFoodId,
        foodGroup,
        purchasedOn,
        printedExpiry,
        createdAt: existingItem?.createdAt ?? nowIso,
        locationSince: existingItem?.locationSince ?? nowIso,
        openedAt,
        thawedAt,
      },
      getCatalogRepository(),
      household.timezone,
    );
  })();

  const effectiveExpiresOn = expiryTouched
    ? values.expiresOn
    : previewExpiry.status === 'calculated'
      ? previewExpiry.expiresOn
      : '';
  const effectiveExpirySource: ExpirySource | null = expiryTouched
    ? values.expiresOn.trim().length > 0
      ? 'USER'
      : null
    : previewExpiry.status === 'calculated'
      ? previewExpiry.expirySource
      : null;
  const showMissingExpiry = !expiryTouched && previewExpiry.status === 'missing';
  const existingBadge = existingItem
    ? expiryBadgeText(t, describeExpiry(existingItem.expiresOn, nowIso, household.timezone))
    : null;

  const onKindChange = (kind: ItemKind) => {
    setFieldErrors({});
    setSubmitError(null);
    setValues((previous) => ({
      ...previous,
      kind,
      productId: kind === 'INGREDIENT' ? previous.productId : null,
      newProductName: kind === 'INGREDIENT' ? previous.newProductName : '',
      newProductBarcode: kind === 'INGREDIENT' ? previous.newProductBarcode : '',
      newProductCatalogFoodId: kind === 'INGREDIENT' ? previous.newProductCatalogFoodId : null,
      newProductFoodGroup: kind === 'INGREDIENT' ? previous.newProductFoodGroup : null,
      recipeRef: kind === 'PREPARED_DISH' ? previous.recipeRef : '',
      portions: kind === 'PREPARED_DISH' ? previous.portions : '',
    }));
  };

  const selectProduct = (productId: string | null) => {
    const chosen = productId !== null ? (products.find((p) => p.id === productId) ?? null) : null;
    setValues((previous) => ({
      ...previous,
      productId,
      unit: chosen ? chosen.defaultUnit : previous.unit,
      newProductName: productId === null ? previous.newProductName : '',
      newProductBarcode: productId === null ? previous.newProductBarcode : '',
      newProductCatalogFoodId: productId === null ? previous.newProductCatalogFoodId : null,
      newProductFoodGroup: productId === null ? previous.newProductFoodGroup : null,
    }));
    setFieldErrors((previous) => ({
      ...previous,
      product: undefined,
      newProductName: undefined,
      newProductBarcode: undefined,
      newProductFoodGroup: undefined,
    }));
    setSubmitError(null);
  };

  const onNewProductNameChange = (value: string) => {
    setValues((previous) => {
      let catalogFoodId = previous.newProductCatalogFoodId ?? null;
      let foodGroup = previous.newProductFoodGroup ?? null;
      if (newCatalogMode === 'auto') {
        const suggestion = suggestFoodForProductName(getCatalogRepository().listFoods(), value);
        catalogFoodId = suggestion?.id ?? null;
        if (suggestion) {
          foodGroup = suggestion.foodGroup;
        }
      }
      return {
        ...previous,
        newProductName: value,
        newProductCatalogFoodId: catalogFoodId,
        newProductFoodGroup: foodGroup,
      };
    });
    setFieldErrors((previous) => ({ ...previous, newProductName: undefined }));
    setSubmitError(null);
  };

  const selectNewProductFood = (food: FoodCatalogEntry) => {
    setNewCatalogMode('manual');
    setValues((previous) => ({
      ...previous,
      newProductCatalogFoodId: food.id,
      newProductFoodGroup: food.foodGroup,
    }));
  };

  const clearNewProductFood = () => {
    setNewCatalogMode('manual');
    setValues((previous) => ({ ...previous, newProductCatalogFoodId: null }));
  };

  const onSave = () => {
    const valuesToValidate: ItemFormValues = { ...values, expiresOn: effectiveExpiresOn };
    const errors = validateItemForm(valuesToValidate);
    setFieldErrors(errors);
    if (hasFormErrors(errors)) {
      return;
    }
    setSaving(true);
    setSubmitError(null);
    try {
      const input = buildItemDetailsInput(valuesToValidate, { expiryEdited: expiryTouched });
      if (mode === 'create') {
        createItem(store, inventoryContext, activeHouseholdId, routeLocation, input);
        setUiLocation(routeLocation);
        router.back();
      } else if (existingItem) {
        updateItem(store, inventoryContext, activeHouseholdId, existingItem.id, input);
        router.back();
      }
    } catch (error) {
      setSubmitError(inventoryErrorKey(error));
    } finally {
      setSaving(false);
    }
  };

  const onMove = (toLocation: Location) => {
    if (!existingItem) {
      return;
    }
    try {
      moveItem(store, inventoryContext, activeHouseholdId, existingItem.id, toLocation);
      setMoveOpen(false);
      setUiLocation(toLocation);
      router.back();
    } catch (error) {
      setActionError(inventoryErrorKey(error));
    }
  };

  const onOpenItem = () => {
    if (!existingItem) {
      return;
    }
    try {
      const result = openItem(store, inventoryContext, activeHouseholdId, existingItem.id);
      setItemVersion((value) => value + 1);
      setValues((previous) => ({
        ...previous,
        state: result.item.state,
        expiresOn: result.item.expiresOn ?? '',
      }));
      setExpiryTouched(result.item.expirySource === 'USER');
      setActionError(null);
    } catch (error) {
      setActionError(inventoryErrorKey(error));
    }
  };

  const onThawItem = () => {
    if (!existingItem) {
      return;
    }
    try {
      const result = thawItem(store, inventoryContext, activeHouseholdId, existingItem.id);
      setItemVersion((value) => value + 1);
      setValues((previous) => ({
        ...previous,
        state: result.item.state,
        expiresOn: result.item.expiresOn ?? '',
      }));
      setExpiryTouched(result.item.expirySource === 'USER');
      setActionError(null);
    } catch (error) {
      setActionError(inventoryErrorKey(error));
    }
  };

  const toggleConsume = () => {
    const next = !consumeOpen;
    setConsumeOpen(next);
    if (next && existingItem) {
      setConsumeQuantity(formatMilliToQuantity(existingItem.quantityMilli));
    }
    setConsumeError(null);
    setActionError(null);
    setDiscardOpen(false);
    setMoveOpen(false);
    setDeletingOpen(false);
  };

  const toggleDiscard = () => {
    const next = !discardOpen;
    setDiscardOpen(next);
    if (next && existingItem) {
      setDiscardQuantity(formatMilliToQuantity(existingItem.quantityMilli));
      setDiscardReason('');
    }
    setDiscardQuantityError(null);
    setDiscardReasonError(null);
    setActionError(null);
    setConsumeOpen(false);
    setMoveOpen(false);
    setDeletingOpen(false);
  };

  const applyQuantityResult = (result: ReturnType<typeof consumeItem>): void => {
    if (result.mode === 'updated') {
      setItemVersion((value) => value + 1);
      setValues((previous) => ({
        ...previous,
        quantity: formatMilliToQuantity(result.item.quantityMilli),
      }));
      return;
    }
    setUiLocation(itemLocation);
    router.back();
  };

  const onConsume = () => {
    if (!existingItem) {
      return;
    }
    const validation = validateQuantityToUse(consumeQuantity, existingItem.quantityMilli);
    if (validation.error !== null || validation.quantityMilli === null) {
      setConsumeError(validation.error ?? 'inventory.validation.quantityInvalid');
      return;
    }
    try {
      const result = consumeItem(
        store,
        inventoryContext,
        activeHouseholdId,
        existingItem.id,
        validation.quantityMilli,
      );
      setConsumeOpen(false);
      setConsumeError(null);
      setActionError(null);
      applyQuantityResult(result);
    } catch (error) {
      setActionError(inventoryErrorKey(error));
    }
  };

  const onDiscard = () => {
    if (!existingItem) {
      return;
    }
    const validation = validateQuantityToUse(discardQuantity, existingItem.quantityMilli);
    const reasonError = validateDiscardReason(discardReason);
    setDiscardQuantityError(validation.error);
    setDiscardReasonError(reasonError);
    if (validation.error !== null || validation.quantityMilli === null || reasonError !== null) {
      return;
    }
    try {
      const result = discardItem(
        store,
        inventoryContext,
        activeHouseholdId,
        existingItem.id,
        validation.quantityMilli,
        discardReason,
      );
      setDiscardOpen(false);
      setDiscardQuantityError(null);
      setDiscardReasonError(null);
      setActionError(null);
      applyQuantityResult(result);
    } catch (error) {
      setActionError(inventoryErrorKey(error));
    }
  };

  const onDelete = () => {
    if (!existingItem) {
      return;
    }
    try {
      deleteItem(store, inventoryContext, activeHouseholdId, existingItem.id);
      setDeletingOpen(false);
      setUiLocation(itemLocation);
      router.back();
    } catch (error) {
      setActionError(inventoryErrorKey(error));
    }
  };

  const canShowOrigin = effectiveExpirySource !== null;
  const validEffectiveExpiry =
    effectiveExpiresOn.length > 0 && isValidIsoCalendarDate(effectiveExpiresOn);
  const effectiveExpiryStatus = describeExpiry(
    validEffectiveExpiry ? effectiveExpiresOn : null,
    nowIso,
    household.timezone,
  );
  const expiryCalloutTone: ExpiryCalloutTone =
    effectiveExpiryStatus.kind === 'expired' || effectiveExpiryStatus.kind === 'today'
      ? 'danger'
      : effectiveExpiryStatus.kind === 'in_days' && effectiveExpiryStatus.days <= 3
        ? 'warning'
        : 'success';
  const expiryDateLabel = (() => {
    if (!validEffectiveExpiry) {
      return '';
    }
    const [year, month, day] = effectiveExpiresOn.split('-').map(Number);
    return new Intl.DateTimeFormat(i18n.language.startsWith('en') ? 'en-GB' : 'es-ES', {
      day: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(year, month - 1, day, 12)));
  })();

  return (
    <AppScreen
      header={
        <HeroHeader
          title={mode === 'create' ? t('inventory.item.newTitle') : t('inventory.item.editTitle')}
          subtitle={household.name}
          actions={
            <IconButton
              testID="item-back"
              icon="arrow-left"
              iconColor={theme.tokens.onPrimary}
              accessibilityLabel={t('inventory.item.back')}
              onPress={() => router.back()}
            />
          }
        >
          <AppText variant="subtitle" color={theme.tokens.headerSubtitle} testID="item-location">
            {t('inventory.item.locationLabel')}: {t(locationLabelKey(itemLocation))}
          </AppText>
          {existingItem ? (
            <AppText
              variant="subtitle"
              color={theme.tokens.headerSubtitle}
              testID="item-expiry-badge"
            >
              {existingBadge ?? t('inventory.noExpiry')}
            </AppText>
          ) : null}
          {scanNotice ? (
            <NoticeBanner
              tone="info"
              labelTestID="item-scan-notice"
              message={t(`scanner.notices.${scanNotice}`)}
            />
          ) : null}
        </HeroHeader>
      }
    >
      <AppCard style={styles.form}>
        <AppText variant="sectionTitle">{t('inventory.item.kindLabel')}</AppText>
        <View style={styles.chips}>
          {ITEM_KINDS.map((kind) => (
            <SelectableChip
              key={kind}
              testID={`item-kind-${kind}`}
              label={t(kindLabelKey(kind))}
              selected={values.kind === kind}
              onPress={() => onKindChange(kind)}
              disabled={saving}
            />
          ))}
        </View>
        {fieldErrors.kind ? (
          <AppText
            variant="bodySecondary"
            color={theme.tokens.dangerText}
            testID="item-kind-error"
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
          >
            {t(fieldErrors.kind)}
          </AppText>
        ) : null}

        {values.kind === 'INGREDIENT' ? (
          <View style={styles.section}>
            <AppText variant="sectionTitle">{t('inventory.item.productLabel')}</AppText>
            <View style={styles.chips}>
              {products.map((product) => (
                <SelectableChip
                  key={product.id}
                  testID={`item-product-${product.id}`}
                  label={product.name}
                  selected={values.productId === product.id}
                  onPress={() => selectProduct(product.id)}
                  disabled={saving}
                />
              ))}
              <SelectableChip
                testID="item-product-new"
                label={t('inventory.item.productNew')}
                selected={values.productId === null}
                onPress={() => selectProduct(null)}
                disabled={saving}
              />
            </View>
            {fieldErrors.product ? (
              <AppText
                variant="bodySecondary"
                color={theme.tokens.dangerText}
                testID="item-product-error"
                accessibilityRole="alert"
                accessibilityLiveRegion="polite"
              >
                {t(fieldErrors.product)}
              </AppText>
            ) : null}

            {values.productId === null ? (
              <View style={styles.section}>
                <FormField
                  testID="item-new-product-name"
                  label={t('inventory.item.productNameLabel')}
                  placeholder={t('inventory.item.productNamePlaceholder')}
                  value={values.newProductName}
                  onChangeText={onNewProductNameChange}
                  errorText={fieldErrors.newProductName ? t(fieldErrors.newProductName) : null}
                  errorTestID="item-new-product-name-error"
                />
                <CatalogFoodPicker
                  testIDPrefix="item-new-product"
                  selectedFoodId={values.newProductCatalogFoodId ?? null}
                  mode={newCatalogMode}
                  onSelect={selectNewProductFood}
                  onClear={clearNewProductFood}
                  disabled={saving}
                />
                <FoodGroupPicker
                  testIDPrefix="item-new-product"
                  selected={values.newProductFoodGroup ?? null}
                  onSelect={(group) =>
                    updateField('newProductFoodGroup', group, 'newProductFoodGroup')
                  }
                  locked={values.newProductCatalogFoodId != null}
                  disabled={saving}
                />
                {fieldErrors.newProductFoodGroup ? (
                  <AppText
                    variant="bodySecondary"
                    color={theme.tokens.dangerText}
                    testID="item-new-product-food-group-error"
                    accessibilityRole="alert"
                    accessibilityLiveRegion="polite"
                  >
                    {t(fieldErrors.newProductFoodGroup)}
                  </AppText>
                ) : null}
                <FormField
                  testID="item-new-product-barcode"
                  label={t('inventory.item.productBarcodeLabel')}
                  value={values.newProductBarcode}
                  onChangeText={(value) =>
                    updateField('newProductBarcode', value, 'newProductBarcode')
                  }
                  autoCapitalize="none"
                  autoCorrect={false}
                  errorText={
                    fieldErrors.newProductBarcode ? t(fieldErrors.newProductBarcode) : null
                  }
                  errorTestID="item-new-product-barcode-error"
                />
              </View>
            ) : null}
          </View>
        ) : (
          <View style={styles.section}>
            <FormField
              testID="item-recipe-ref"
              label={t('inventory.item.recipeRefLabel')}
              placeholder={t('inventory.item.recipeRefPlaceholder')}
              value={values.recipeRef}
              onChangeText={(value) => updateField('recipeRef', value, 'recipeRef')}
              errorText={fieldErrors.recipeRef ? t(fieldErrors.recipeRef) : null}
              errorTestID="item-recipe-ref-error"
            />
            <FormField
              testID="item-portions"
              label={t('inventory.item.portionsLabel')}
              placeholder={t('inventory.item.portionsPlaceholder')}
              value={values.portions}
              onChangeText={(value) => updateField('portions', value, 'portions')}
              keyboardType="number-pad"
              errorText={fieldErrors.portions ? t(fieldErrors.portions) : null}
              errorTestID="item-portions-error"
            />
          </View>
        )}

        <FormField
          testID="item-quantity"
          label={t('inventory.item.quantityLabel')}
          placeholder={t('inventory.item.quantityPlaceholder')}
          value={values.quantity}
          onChangeText={(value) => updateField('quantity', value, 'quantity')}
          keyboardType="decimal-pad"
          errorText={fieldErrors.quantity ? t(fieldErrors.quantity) : null}
          errorTestID="item-quantity-error"
        />

        <AppText variant="sectionTitle">{t('inventory.item.unitLabel')}</AppText>
        <View style={styles.chips}>
          {UNITS.map((unit: Unit) => (
            <SelectableChip
              key={unit}
              testID={`item-unit-${unit}`}
              label={t(unitLabelKey(unit))}
              selected={values.unit === unit}
              onPress={() => updateField('unit', unit)}
              disabled={saving}
            />
          ))}
        </View>
        {fieldErrors.unit ? (
          <AppText
            variant="bodySecondary"
            color={theme.tokens.dangerText}
            testID="item-unit-error"
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
          >
            {t(fieldErrors.unit)}
          </AppText>
        ) : null}

        <AppText variant="sectionTitle">{t('inventory.item.stateLabel')}</AppText>
        <View style={styles.chips}>
          {ITEM_STATES.map((state: ItemState) => (
            <SelectableChip
              key={state}
              testID={`item-state-${state}`}
              label={t(stateLabelKey(state))}
              selected={values.state === state}
              onPress={() => updateField('state', state)}
              disabled={saving}
            />
          ))}
        </View>
        {fieldErrors.state ? (
          <AppText
            variant="bodySecondary"
            color={theme.tokens.dangerText}
            testID="item-state-error"
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
          >
            {t(fieldErrors.state)}
          </AppText>
        ) : null}

        {validEffectiveExpiry ? (
          <ExpiryCallout
            testID="item-expiry-callout"
            tone={expiryCalloutTone}
            heading={t('inventory.item.expiryEstimateTitle')}
            dateLabel={expiryDateLabel}
            helper={t('inventory.item.expiryEstimateHint')}
          />
        ) : null}

        <FormField
          testID="item-purchased-on"
          label={t('inventory.item.purchasedOnLabel')}
          placeholder={t('inventory.item.datePlaceholder')}
          value={values.purchasedOn}
          onChangeText={(value) => updateField('purchasedOn', value, 'purchasedOn')}
          autoCapitalize="none"
          autoCorrect={false}
          errorText={fieldErrors.purchasedOn ? t(fieldErrors.purchasedOn) : null}
          errorTestID="item-purchased-on-error"
        />

        <FormField
          testID="item-printed-expiry"
          label={t('inventory.item.printedExpiryLabel')}
          placeholder={t('inventory.item.datePlaceholder')}
          value={values.printedExpiry}
          onChangeText={(value) => updateField('printedExpiry', value, 'printedExpiry')}
          autoCapitalize="none"
          autoCorrect={false}
          errorText={fieldErrors.printedExpiry ? t(fieldErrors.printedExpiry) : null}
          errorTestID="item-printed-expiry-error"
        />

        <FormField
          testID="item-expires-on"
          label={t('inventory.item.expiresOnLabel')}
          placeholder={t('inventory.item.datePlaceholder')}
          value={effectiveExpiresOn}
          onChangeText={(value) => {
            setExpiryTouched(true);
            updateField('expiresOn', value, 'expiresOn');
          }}
          autoCapitalize="none"
          autoCorrect={false}
          errorText={fieldErrors.expiresOn ? t(fieldErrors.expiresOn) : null}
          errorTestID="item-expires-on-error"
        />

        {canShowOrigin ? (
          <AppText
            testID="item-expiry-origin"
            variant="bodySecondary"
            color={theme.tokens.textMuted}
          >
            {t('inventory.item.expiryOriginLabel')}:{' '}
            {t(expirySourceLabelKey(effectiveExpirySource))}
          </AppText>
        ) : null}
        {showMissingExpiry ? (
          <AppText
            variant="bodySecondary"
            color={theme.tokens.dangerText}
            testID="item-expiry-missing"
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
          >
            {t(
              previewExpiry.status === 'missing' && previewExpiry.reason === 'missing_timestamp'
                ? 'inventory.item.expiryMissingTimestamp'
                : 'inventory.item.expiryMissingRule',
            )}
          </AppText>
        ) : null}
        {expiryTouched && (mode === 'create' || existingItem?.expirySource !== 'USER') ? (
          <PillButton
            testID="item-expiry-recalculate"
            variant="text"
            compact
            onPress={() => {
              setExpiryTouched(false);
              updateField('expiresOn', '');
            }}
            disabled={saving}
          >
            {t('inventory.item.expiryRecalculate')}
          </PillButton>
        ) : null}

        <AppText variant="bodySecondary" color={theme.tokens.textMuted} testID="item-food-safety">
          {t('inventory.item.foodSafety')}
        </AppText>

        {submitError ? (
          <AppText
            variant="bodySecondary"
            color={theme.tokens.dangerText}
            testID="item-submit-error"
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
          >
            {t(submitError)}
          </AppText>
        ) : null}

        <PillButton
          testID="item-save"
          variant="primary"
          onPress={onSave}
          loading={saving}
          disabled={saving}
        >
          {saving ? t('inventory.item.saving') : t('inventory.item.save')}
        </PillButton>
        <PillButton
          testID="item-cancel"
          variant="text"
          onPress={() => router.back()}
          disabled={saving}
        >
          {t('inventory.item.cancel')}
        </PillButton>
      </AppCard>

      {mode === 'edit' ? (
        <AppCard style={styles.form}>
          {existingItem && existingItem.state === 'THAWED' ? (
            <View style={styles.section}>
              <NoticeBanner
                tone="info"
                testID="item-thawed-notice"
                message={t('inventory.item.thawedNotice')}
              />
              {existingItem.location === 'FREEZER' ? (
                <PillButton
                  testID="item-move-fridge"
                  variant="tonal"
                  onPress={() => onMove('FRIDGE')}
                >
                  {t('inventory.item.moveToFridge')}
                </PillButton>
              ) : null}
            </View>
          ) : null}

          {existingItem &&
          existingItem.state === 'SEALED' &&
          existingItem.location !== 'FREEZER' ? (
            <PillButton testID="item-open" variant="outline" onPress={onOpenItem}>
              {t('inventory.item.openButton')}
            </PillButton>
          ) : null}

          {existingItem &&
          existingItem.location === 'FREEZER' &&
          existingItem.state !== 'THAWED' ? (
            <PillButton testID="item-thaw" variant="outline" onPress={onThawItem}>
              {t('inventory.item.thawButton')}
            </PillButton>
          ) : null}

          <PillButton testID="item-consume" variant="outline" onPress={toggleConsume}>
            {t('inventory.item.consumeButton')}
          </PillButton>
          {consumeOpen ? (
            <View style={styles.confirm}>
              <AppText variant="itemTitle">{t('inventory.item.consumeTitle')}</AppText>
              <FormField
                testID="item-consume-quantity"
                label={t('inventory.item.quantityLabel')}
                value={consumeQuantity}
                onChangeText={(value) => {
                  setConsumeQuantity(value);
                  setConsumeError(null);
                  setActionError(null);
                }}
                keyboardType="decimal-pad"
                errorText={consumeError ? t(consumeError) : null}
                errorTestID="item-consume-error"
              />
              <PillButton testID="confirm-consume-item" variant="primary" onPress={onConsume}>
                {t('inventory.item.consumeConfirm')}
              </PillButton>
              <PillButton
                testID="cancel-consume"
                variant="text"
                onPress={() => setConsumeOpen(false)}
              >
                {t('inventory.item.cancel')}
              </PillButton>
            </View>
          ) : null}

          <PillButton testID="item-discard" variant="outline" onPress={toggleDiscard}>
            {t('inventory.item.discardButton')}
          </PillButton>
          {discardOpen ? (
            <View style={styles.confirm}>
              <AppText variant="itemTitle">{t('inventory.item.discardTitle')}</AppText>
              <FormField
                testID="item-discard-quantity"
                label={t('inventory.item.quantityLabel')}
                value={discardQuantity}
                onChangeText={(value) => {
                  setDiscardQuantity(value);
                  setDiscardQuantityError(null);
                  setActionError(null);
                }}
                keyboardType="decimal-pad"
                errorText={discardQuantityError ? t(discardQuantityError) : null}
                errorTestID="item-discard-quantity-error"
              />
              <FormField
                testID="item-discard-reason"
                label={t('inventory.item.discardReasonLabel')}
                placeholder={t('inventory.item.discardReasonPlaceholder')}
                value={discardReason}
                onChangeText={(value) => {
                  setDiscardReason(value);
                  setDiscardReasonError(null);
                  setActionError(null);
                }}
                errorText={discardReasonError ? t(discardReasonError) : null}
                errorTestID="item-discard-reason-error"
              />
              <PillButton testID="confirm-discard-item" variant="danger" onPress={onDiscard}>
                {t('inventory.item.discardConfirm')}
              </PillButton>
              <PillButton
                testID="cancel-discard"
                variant="text"
                onPress={() => setDiscardOpen(false)}
              >
                {t('inventory.item.cancel')}
              </PillButton>
            </View>
          ) : null}

          <PillButton
            testID="item-move"
            variant="outline"
            onPress={() => {
              setMoveOpen((open) => !open);
              setDeletingOpen(false);
              setConsumeOpen(false);
              setDiscardOpen(false);
              setActionError(null);
            }}
          >
            {t('inventory.item.moveButton')}
          </PillButton>
          {moveOpen ? (
            <View style={styles.confirm}>
              <AppText variant="itemTitle">{t('inventory.item.moveTitle')}</AppText>
              {existingItem?.state === 'THAWED' ? (
                <AppText
                  testID="item-refreeze-warning"
                  variant="bodySecondary"
                  color={theme.tokens.dangerText}
                >
                  {t('inventory.item.refreezeWarning')}
                </AppText>
              ) : null}
              <View style={styles.chips}>
                {LOCATIONS.filter((candidate) => candidate !== itemLocation).map((candidate) => (
                  <PillButton
                    key={candidate}
                    testID={`move-to-${candidate}`}
                    variant="tonal"
                    onPress={() => onMove(candidate)}
                  >
                    {t('inventory.item.moveTo', { location: t(locationLabelKey(candidate)) })}
                  </PillButton>
                ))}
              </View>
              <PillButton testID="cancel-move" variant="text" onPress={() => setMoveOpen(false)}>
                {t('inventory.item.cancel')}
              </PillButton>
            </View>
          ) : null}

          <PillButton
            testID="item-delete"
            variant="dangerText"
            onPress={() => {
              setDeletingOpen((open) => !open);
              setMoveOpen(false);
              setConsumeOpen(false);
              setDiscardOpen(false);
              setActionError(null);
            }}
          >
            {t('inventory.item.deleteButton')}
          </PillButton>
          {deletingOpen ? (
            <View style={styles.confirm}>
              <AppText variant="itemTitle">{t('inventory.item.deleteConfirmTitle')}</AppText>
              <AppText variant="body" color={theme.tokens.textMuted}>
                {t('inventory.item.deleteConfirmBody')}
              </AppText>
              <PillButton testID="confirm-delete-item" variant="danger" onPress={onDelete}>
                {t('inventory.item.confirmDelete')}
              </PillButton>
              <PillButton
                testID="cancel-delete-item"
                variant="text"
                onPress={() => setDeletingOpen(false)}
              >
                {t('inventory.item.cancel')}
              </PillButton>
            </View>
          ) : null}

          {actionError ? (
            <AppText
              variant="bodySecondary"
              color={theme.tokens.dangerText}
              testID="item-action-error"
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
            >
              {t(actionError)}
            </AppText>
          ) : null}
        </AppCard>
      ) : null}
    </AppScreen>
  );
}

export function ItemNewScreen() {
  return <ItemForm mode="create" />;
}

export function ItemEditScreen() {
  return <ItemForm mode="edit" />;
}

const styles = StyleSheet.create({
  form: { gap: spacing.sm },
  section: { gap: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  confirm: { gap: spacing.xs, paddingVertical: spacing.xxs },
});
