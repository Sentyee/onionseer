import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, HelperText, Surface, Text, TextInput, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';

import { ScreenContainer } from '@/src/core/ui/ScreenContainer';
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
  const { t } = useTranslation();
  const router = useRouter();
  const theme = useTheme();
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
      <ScreenContainer>
        <View style={styles.header}>
          <Button testID="item-back" mode="text" onPress={() => router.back()}>
            {t('inventory.item.back')}
          </Button>
          <Text variant="headlineSmall">{t('inventory.item.notFoundTitle')}</Text>
          <Text variant="bodyMedium">{t('inventory.item.notFoundBody')}</Text>
        </View>
      </ScreenContainer>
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

  return (
    <ScreenContainer>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <Button testID="item-back" mode="text" onPress={() => router.back()}>
            {t('inventory.item.back')}
          </Button>
          <Text variant="labelMedium">{household.name}</Text>
        </View>
        <Text variant="headlineSmall">
          {mode === 'create' ? t('inventory.item.newTitle') : t('inventory.item.editTitle')}
        </Text>
        <Text variant="bodyMedium" testID="item-location">
          {t('inventory.item.locationLabel')}: {t(locationLabelKey(itemLocation))}
        </Text>
        {existingItem ? (
          <Text testID="item-expiry-badge" variant="labelMedium">
            {existingBadge ?? t('inventory.noExpiry')}
          </Text>
        ) : null}
        {scanNotice ? (
          <HelperText type="info" visible testID="item-scan-notice">
            {t(`scanner.notices.${scanNotice}`)}
          </HelperText>
        ) : null}
      </View>

      <Surface elevation={1} style={styles.form}>
        <Text variant="titleSmall">{t('inventory.item.kindLabel')}</Text>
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
          <HelperText type="error" visible testID="item-kind-error">
            {t(fieldErrors.kind)}
          </HelperText>
        ) : null}

        {values.kind === 'INGREDIENT' ? (
          <View style={styles.section}>
            <Text variant="titleSmall">{t('inventory.item.productLabel')}</Text>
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
              <HelperText type="error" visible testID="item-product-error">
                {t(fieldErrors.product)}
              </HelperText>
            ) : null}

            {values.productId === null ? (
              <View style={styles.section}>
                <TextInput
                  testID="item-new-product-name"
                  mode="outlined"
                  label={t('inventory.item.productNameLabel')}
                  placeholder={t('inventory.item.productNamePlaceholder')}
                  value={values.newProductName}
                  onChangeText={onNewProductNameChange}
                  error={Boolean(fieldErrors.newProductName)}
                />
                {fieldErrors.newProductName ? (
                  <HelperText type="error" visible testID="item-new-product-name-error">
                    {t(fieldErrors.newProductName)}
                  </HelperText>
                ) : null}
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
                  <HelperText type="error" visible testID="item-new-product-food-group-error">
                    {t(fieldErrors.newProductFoodGroup)}
                  </HelperText>
                ) : null}
                <TextInput
                  testID="item-new-product-barcode"
                  mode="outlined"
                  label={t('inventory.item.productBarcodeLabel')}
                  value={values.newProductBarcode}
                  onChangeText={(value) =>
                    updateField('newProductBarcode', value, 'newProductBarcode')
                  }
                  autoCapitalize="none"
                  autoCorrect={false}
                  error={Boolean(fieldErrors.newProductBarcode)}
                />
                {fieldErrors.newProductBarcode ? (
                  <HelperText type="error" visible testID="item-new-product-barcode-error">
                    {t(fieldErrors.newProductBarcode)}
                  </HelperText>
                ) : null}
              </View>
            ) : null}
          </View>
        ) : (
          <View style={styles.section}>
            <TextInput
              testID="item-recipe-ref"
              mode="outlined"
              label={t('inventory.item.recipeRefLabel')}
              placeholder={t('inventory.item.recipeRefPlaceholder')}
              value={values.recipeRef}
              onChangeText={(value) => updateField('recipeRef', value, 'recipeRef')}
              error={Boolean(fieldErrors.recipeRef)}
            />
            {fieldErrors.recipeRef ? (
              <HelperText type="error" visible testID="item-recipe-ref-error">
                {t(fieldErrors.recipeRef)}
              </HelperText>
            ) : null}
            <TextInput
              testID="item-portions"
              mode="outlined"
              label={t('inventory.item.portionsLabel')}
              placeholder={t('inventory.item.portionsPlaceholder')}
              value={values.portions}
              onChangeText={(value) => updateField('portions', value, 'portions')}
              keyboardType="number-pad"
              error={Boolean(fieldErrors.portions)}
            />
            {fieldErrors.portions ? (
              <HelperText type="error" visible testID="item-portions-error">
                {t(fieldErrors.portions)}
              </HelperText>
            ) : null}
          </View>
        )}

        <TextInput
          testID="item-quantity"
          mode="outlined"
          label={t('inventory.item.quantityLabel')}
          placeholder={t('inventory.item.quantityPlaceholder')}
          value={values.quantity}
          onChangeText={(value) => updateField('quantity', value, 'quantity')}
          keyboardType="decimal-pad"
          error={Boolean(fieldErrors.quantity)}
        />
        {fieldErrors.quantity ? (
          <HelperText type="error" visible testID="item-quantity-error">
            {t(fieldErrors.quantity)}
          </HelperText>
        ) : null}

        <Text variant="titleSmall">{t('inventory.item.unitLabel')}</Text>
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
          <HelperText type="error" visible>
            {t(fieldErrors.unit)}
          </HelperText>
        ) : null}

        <Text variant="titleSmall">{t('inventory.item.stateLabel')}</Text>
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
          <HelperText type="error" visible>
            {t(fieldErrors.state)}
          </HelperText>
        ) : null}

        <TextInput
          testID="item-purchased-on"
          mode="outlined"
          label={t('inventory.item.purchasedOnLabel')}
          placeholder={t('inventory.item.datePlaceholder')}
          value={values.purchasedOn}
          onChangeText={(value) => updateField('purchasedOn', value, 'purchasedOn')}
          autoCapitalize="none"
          autoCorrect={false}
          error={Boolean(fieldErrors.purchasedOn)}
        />
        {fieldErrors.purchasedOn ? (
          <HelperText type="error" visible testID="item-purchased-on-error">
            {t(fieldErrors.purchasedOn)}
          </HelperText>
        ) : null}

        <TextInput
          testID="item-printed-expiry"
          mode="outlined"
          label={t('inventory.item.printedExpiryLabel')}
          placeholder={t('inventory.item.datePlaceholder')}
          value={values.printedExpiry}
          onChangeText={(value) => updateField('printedExpiry', value, 'printedExpiry')}
          autoCapitalize="none"
          autoCorrect={false}
          error={Boolean(fieldErrors.printedExpiry)}
        />
        {fieldErrors.printedExpiry ? (
          <HelperText type="error" visible testID="item-printed-expiry-error">
            {t(fieldErrors.printedExpiry)}
          </HelperText>
        ) : null}

        <TextInput
          testID="item-expires-on"
          mode="outlined"
          label={t('inventory.item.expiresOnLabel')}
          placeholder={t('inventory.item.datePlaceholder')}
          value={effectiveExpiresOn}
          onChangeText={(value) => {
            setExpiryTouched(true);
            updateField('expiresOn', value, 'expiresOn');
          }}
          autoCapitalize="none"
          autoCorrect={false}
          error={Boolean(fieldErrors.expiresOn)}
        />
        {fieldErrors.expiresOn ? (
          <HelperText type="error" visible testID="item-expires-on-error">
            {t(fieldErrors.expiresOn)}
          </HelperText>
        ) : null}
        {canShowOrigin ? (
          <Text testID="item-expiry-origin" variant="bodySmall">
            {t('inventory.item.expiryOriginLabel')}:{' '}
            {t(expirySourceLabelKey(effectiveExpirySource))}
          </Text>
        ) : null}
        {showMissingExpiry ? (
          <HelperText type="error" visible testID="item-expiry-missing">
            {t(
              previewExpiry.status === 'missing' && previewExpiry.reason === 'missing_timestamp'
                ? 'inventory.item.expiryMissingTimestamp'
                : 'inventory.item.expiryMissingRule',
            )}
          </HelperText>
        ) : null}
        {expiryTouched && (mode === 'create' || existingItem?.expirySource !== 'USER') ? (
          <Button
            testID="item-expiry-recalculate"
            mode="text"
            compact
            onPress={() => {
              setExpiryTouched(false);
              updateField('expiresOn', '');
            }}
            disabled={saving}
          >
            {t('inventory.item.expiryRecalculate')}
          </Button>
        ) : null}

        <Text testID="item-food-safety" variant="bodySmall" style={styles.muted}>
          {t('inventory.item.foodSafety')}
        </Text>

        {submitError ? (
          <HelperText type="error" visible testID="item-submit-error">
            {t(submitError)}
          </HelperText>
        ) : null}

        <Button
          testID="item-save"
          mode="contained"
          onPress={onSave}
          loading={saving}
          disabled={saving}
        >
          {saving ? t('inventory.item.saving') : t('inventory.item.save')}
        </Button>
        <Button testID="item-cancel" mode="text" onPress={() => router.back()} disabled={saving}>
          {t('inventory.item.cancel')}
        </Button>
      </Surface>

      {mode === 'edit' ? (
        <Surface elevation={1} style={styles.form}>
          {existingItem && existingItem.state === 'THAWED' ? (
            <Surface
              elevation={0}
              testID="item-thawed-notice"
              style={[styles.notice, { backgroundColor: theme.colors.secondaryContainer }]}
            >
              <Text variant="bodyMedium">{t('inventory.item.thawedNotice')}</Text>
              {existingItem.location === 'FREEZER' ? (
                <Button
                  testID="item-move-fridge"
                  mode="contained-tonal"
                  onPress={() => onMove('FRIDGE')}
                >
                  {t('inventory.item.moveToFridge')}
                </Button>
              ) : null}
            </Surface>
          ) : null}

          {existingItem &&
          existingItem.state === 'SEALED' &&
          existingItem.location !== 'FREEZER' ? (
            <Button testID="item-open" mode="outlined" onPress={onOpenItem}>
              {t('inventory.item.openButton')}
            </Button>
          ) : null}

          {existingItem &&
          existingItem.location === 'FREEZER' &&
          existingItem.state !== 'THAWED' ? (
            <Button testID="item-thaw" mode="outlined" onPress={onThawItem}>
              {t('inventory.item.thawButton')}
            </Button>
          ) : null}

          <Button testID="item-consume" mode="outlined" onPress={toggleConsume}>
            {t('inventory.item.consumeButton')}
          </Button>
          {consumeOpen ? (
            <View style={styles.confirm}>
              <Text variant="titleSmall">{t('inventory.item.consumeTitle')}</Text>
              <TextInput
                testID="item-consume-quantity"
                mode="outlined"
                label={t('inventory.item.quantityLabel')}
                value={consumeQuantity}
                onChangeText={(value) => {
                  setConsumeQuantity(value);
                  setConsumeError(null);
                  setActionError(null);
                }}
                keyboardType="decimal-pad"
                error={consumeError !== null}
              />
              {consumeError ? (
                <HelperText type="error" visible testID="item-consume-error">
                  {t(consumeError)}
                </HelperText>
              ) : null}
              <Button testID="confirm-consume-item" mode="contained" onPress={onConsume}>
                {t('inventory.item.consumeConfirm')}
              </Button>
              <Button testID="cancel-consume" mode="text" onPress={() => setConsumeOpen(false)}>
                {t('inventory.item.cancel')}
              </Button>
            </View>
          ) : null}

          <Button testID="item-discard" mode="outlined" onPress={toggleDiscard}>
            {t('inventory.item.discardButton')}
          </Button>
          {discardOpen ? (
            <View style={styles.confirm}>
              <Text variant="titleSmall">{t('inventory.item.discardTitle')}</Text>
              <TextInput
                testID="item-discard-quantity"
                mode="outlined"
                label={t('inventory.item.quantityLabel')}
                value={discardQuantity}
                onChangeText={(value) => {
                  setDiscardQuantity(value);
                  setDiscardQuantityError(null);
                  setActionError(null);
                }}
                keyboardType="decimal-pad"
                error={discardQuantityError !== null}
              />
              {discardQuantityError ? (
                <HelperText type="error" visible testID="item-discard-quantity-error">
                  {t(discardQuantityError)}
                </HelperText>
              ) : null}
              <TextInput
                testID="item-discard-reason"
                mode="outlined"
                label={t('inventory.item.discardReasonLabel')}
                placeholder={t('inventory.item.discardReasonPlaceholder')}
                value={discardReason}
                onChangeText={(value) => {
                  setDiscardReason(value);
                  setDiscardReasonError(null);
                  setActionError(null);
                }}
                error={discardReasonError !== null}
              />
              {discardReasonError ? (
                <HelperText type="error" visible testID="item-discard-reason-error">
                  {t(discardReasonError)}
                </HelperText>
              ) : null}
              <Button testID="confirm-discard-item" mode="contained" onPress={onDiscard}>
                {t('inventory.item.discardConfirm')}
              </Button>
              <Button testID="cancel-discard" mode="text" onPress={() => setDiscardOpen(false)}>
                {t('inventory.item.cancel')}
              </Button>
            </View>
          ) : null}

          <Button
            testID="item-move"
            mode="outlined"
            onPress={() => {
              setMoveOpen((open) => !open);
              setDeletingOpen(false);
              setConsumeOpen(false);
              setDiscardOpen(false);
              setActionError(null);
            }}
          >
            {t('inventory.item.moveButton')}
          </Button>
          {moveOpen ? (
            <View style={styles.confirm}>
              <Text variant="titleSmall">{t('inventory.item.moveTitle')}</Text>
              {existingItem?.state === 'THAWED' ? (
                <Text testID="item-refreeze-warning" variant="bodySmall">
                  {t('inventory.item.refreezeWarning')}
                </Text>
              ) : null}
              <View style={styles.chips}>
                {LOCATIONS.filter((candidate) => candidate !== itemLocation).map((candidate) => (
                  <Button
                    key={candidate}
                    testID={`move-to-${candidate}`}
                    mode="contained-tonal"
                    onPress={() => onMove(candidate)}
                  >
                    {t('inventory.item.moveTo', { location: t(locationLabelKey(candidate)) })}
                  </Button>
                ))}
              </View>
              <Button testID="cancel-move" mode="text" onPress={() => setMoveOpen(false)}>
                {t('inventory.item.cancel')}
              </Button>
            </View>
          ) : null}

          <Button
            testID="item-delete"
            mode="outlined"
            textColor={theme.colors.error}
            onPress={() => {
              setDeletingOpen((open) => !open);
              setMoveOpen(false);
              setConsumeOpen(false);
              setDiscardOpen(false);
              setActionError(null);
            }}
          >
            {t('inventory.item.deleteButton')}
          </Button>
          {deletingOpen ? (
            <View style={styles.confirm}>
              <Text variant="titleSmall">{t('inventory.item.deleteConfirmTitle')}</Text>
              <Text variant="bodyMedium">{t('inventory.item.deleteConfirmBody')}</Text>
              <Button
                testID="confirm-delete-item"
                mode="contained"
                buttonColor={theme.colors.error}
                textColor={theme.colors.onError}
                onPress={onDelete}
              >
                {t('inventory.item.confirmDelete')}
              </Button>
              <Button
                testID="cancel-delete-item"
                mode="text"
                onPress={() => setDeletingOpen(false)}
              >
                {t('inventory.item.cancel')}
              </Button>
            </View>
          ) : null}

          {actionError ? (
            <HelperText type="error" visible testID="item-action-error">
              {t(actionError)}
            </HelperText>
          ) : null}
        </Surface>
      ) : null}
    </ScreenContainer>
  );
}

export function ItemNewScreen() {
  return <ItemForm mode="create" />;
}

export function ItemEditScreen() {
  return <ItemForm mode="edit" />;
}

const styles = StyleSheet.create({
  header: { gap: 4 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  form: { padding: 16, borderRadius: 16, gap: 10 },
  section: { gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  confirm: { gap: 8, paddingVertical: 4 },
  notice: { padding: 12, borderRadius: 12, gap: 8 },
  muted: { opacity: 0.75 },
});
