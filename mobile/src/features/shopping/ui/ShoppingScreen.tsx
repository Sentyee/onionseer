import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppIconButton as IconButton } from '@/src/core/ui/AppIconButton';
import { useTranslation } from 'react-i18next';

import { useIsOnline } from '@/src/core/network/useIsOnline';
import { AppBottomNav } from '@/src/core/ui/AppBottomNav';
import { AppCard } from '@/src/core/ui/AppCard';
import { AppScreen } from '@/src/core/ui/AppScreen';
import { AppText } from '@/src/core/ui/AppText';
import { Badge } from '@/src/core/ui/Badge';
import { FormField } from '@/src/core/ui/FormField';
import { HeroHeader } from '@/src/core/ui/HeroHeader';
import { PillButton } from '@/src/core/ui/PillButton';
import { EmptyState, NoticeBanner } from '@/src/core/ui/StateViews';
import { useAppTheme } from '@/src/core/ui/theme';
import { spacing } from '@/src/core/ui/tokens';
import { useSessionStore } from '@/src/features/auth/data/sessionStore';
import type { FoodCatalogEntry, FoodGroup } from '@/src/features/catalog/domain/catalog';
import { suggestFoodForProductName } from '@/src/features/catalog/domain/foodSuggestion';
import { listCachedHouseholds } from '@/src/features/household/data/householdRepository';
import { useSyncRuntimeStore } from '@/src/features/inventory/data/sync/syncStateStore';
import {
  calculateExpiry,
  isValidIsoCalendarDate,
  type ExpiryCalculation,
} from '@/src/features/inventory/domain/expiry/expiry';
import { unitLabelKey } from '@/src/features/inventory/domain/labels';
import {
  formatMilliToQuantity,
  parseQuantityToMilli,
} from '@/src/features/inventory/domain/quantity';
import {
  LOCATIONS,
  UNITS,
  isUnit,
  type Location,
  type Unit,
} from '@/src/features/inventory/domain/types';
import {
  isReasonableIsoDate,
  validateBarcode,
  validateProductName,
} from '@/src/features/inventory/domain/validation';
import { CatalogFoodPicker } from '@/src/features/inventory/ui/CatalogFoodPicker';
import { FoodGroupPicker } from '@/src/features/inventory/ui/FoodGroupPicker';
import { SelectableChip } from '@/src/features/inventory/ui/SelectableChip';
import { expirySourceLabelKey } from '@/src/features/inventory/ui/expiryLabels';
import { shoppingErrorKey } from '@/src/features/shopping/domain/errors';
import {
  buyShoppingItem,
  createManualShoppingItem,
  deleteShoppingItem,
  listPendingShoppingItems,
  refreshShoppingList,
  updateManualShoppingItem,
} from '@/src/features/shopping/domain/useCases';
import {
  validateShoppingLocation,
  validateShoppingName,
} from '@/src/features/shopping/domain/validation';
import type { BuyShoppingItemInput } from '@/src/features/shopping/domain/types';
import {
  getAppDatabase,
  getCatalogRepository,
  getInventoryStore,
  inventoryContext,
} from '@/src/services';

interface ManualFormErrors {
  name?: string;
  quantity?: string;
  unit?: string;
}

type BuyFormErrors = Record<string, string | undefined>;

export default function ShoppingScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const theme = useAppTheme();
  const isOnline = useIsOnline();

  const activeHouseholdId = useSessionStore((state) => state.activeHouseholdId);
  const store = getInventoryStore();
  const runtime = useSyncRuntimeStore((state) =>
    activeHouseholdId ? state.households[activeHouseholdId] : undefined,
  );
  const runtimeVersion = runtime?.version ?? 0;

  const [refreshToken, setRefreshToken] = useState(0);
  const reload = useCallback(() => setRefreshToken((value) => value + 1), []);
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

  const products = useMemo(() => {
    if (!activeHouseholdId) {
      return [];
    }
    void refreshToken;
    return store.listProducts(activeHouseholdId);
  }, [activeHouseholdId, store, refreshToken]);

  const pendingItems = useMemo(() => {
    if (!activeHouseholdId) {
      return [];
    }
    void refreshToken;
    void runtimeVersion;
    return listPendingShoppingItems(store, activeHouseholdId);
  }, [activeHouseholdId, store, refreshToken, runtimeVersion]);

  const [pageError, setPageError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);

  const [formMode, setFormMode] = useState<'new' | 'edit' | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState<Unit>('UNIT');
  const [linkedProductId, setLinkedProductId] = useState<string | null>(null);
  const [formErrors, setFormErrors] = useState<ManualFormErrors>({});

  const [buyingId, setBuyingId] = useState<string | null>(null);
  const [buyLocation, setBuyLocation] = useState<Location | null>(null);
  const [buyQuantity, setBuyQuantity] = useState('');
  const [buyProductChoice, setBuyProductChoice] = useState<string | null>(null);
  const [buyNewName, setBuyNewName] = useState('');
  const [buyNewBarcode, setBuyNewBarcode] = useState('');
  const [buyNewCatalogFoodId, setBuyNewCatalogFoodId] = useState<string | null>(null);
  const [buyNewFoodGroup, setBuyNewFoodGroup] = useState<FoodGroup | null>(null);
  const [buyNewCatalogMode, setBuyNewCatalogMode] = useState<'auto' | 'manual'>('auto');
  const [buyPurchasedOn, setBuyPurchasedOn] = useState('');
  const [buyPrintedExpiry, setBuyPrintedExpiry] = useState('');
  const [buyExpiresOn, setBuyExpiresOn] = useState('');
  const [buyExpiryTouched, setBuyExpiryTouched] = useState(false);
  const [buyErrors, setBuyErrors] = useState<BuyFormErrors>({});

  if (!activeHouseholdId || !household) {
    return <Redirect href="/households" />;
  }

  const clearForms = () => {
    setFormMode(null);
    setEditingId(null);
    setFormErrors({});
    setBuyingId(null);
    setBuyErrors({});
  };

  const openNewForm = () => {
    clearForms();
    setDeletingId(null);
    setPageError(null);
    setFormMode('new');
    setName('');
    setQuantity('');
    setUnit('UNIT');
    setLinkedProductId(null);
  };

  const openEditForm = (itemId: string) => {
    const item = store.getShoppingItem(activeHouseholdId, itemId);
    if (!item || item.status !== 'PENDING' || item.deletedAt !== null) {
      setPageError('shopping.errors.itemNotFound');
      return;
    }
    clearForms();
    setDeletingId(null);
    setPageError(null);
    setFormMode('edit');
    setEditingId(item.id);
    setName(item.name);
    setQuantity(formatMilliToQuantity(item.quantityMilli));
    setUnit(item.unit);
    setLinkedProductId(
      item.productId !== null && products.some((product) => product.id === item.productId)
        ? item.productId
        : null,
    );
  };

  const selectLinkedProduct = (productId: string | null) => {
    setLinkedProductId(productId);
    setFormErrors((previous) => ({ ...previous, unit: undefined }));
    setPageError(null);
    if (productId === null) {
      return;
    }
    const product = products.find((candidate) => candidate.id === productId);
    if (!product) {
      return;
    }
    setUnit(product.defaultUnit);
    setName(product.name);
    setFormErrors((previous) => ({ ...previous, name: undefined }));
  };

  const onSaveManual = () => {
    const errors: ManualFormErrors = {};
    const nameError = validateShoppingName(name);
    if (nameError) {
      errors.name = nameError;
    }
    let quantityMilli: number | null = null;
    if (quantity.trim().length === 0) {
      errors.quantity = 'inventory.validation.quantityRequired';
    } else {
      quantityMilli = parseQuantityToMilli(quantity);
      if (quantityMilli === null) {
        errors.quantity = 'inventory.validation.quantityInvalid';
      }
    }
    if (!isUnit(unit)) {
      errors.unit = 'inventory.validation.unitInvalid';
    }
    setFormErrors(errors);
    if (Object.values(errors).some((value) => value !== undefined) || quantityMilli === null) {
      return;
    }
    setSaving(true);
    setPageError(null);
    try {
      const input = {
        productId: linkedProductId,
        name,
        quantityMilli,
        unit,
      };
      if (formMode === 'edit' && editingId !== null) {
        updateManualShoppingItem(store, inventoryContext, activeHouseholdId, editingId, input);
      } else {
        createManualShoppingItem(store, inventoryContext, activeHouseholdId, input);
      }
      clearForms();
      reload();
    } catch (error) {
      setPageError(shoppingErrorKey(error));
    } finally {
      setSaving(false);
    }
  };

  const onDelete = (itemId: string) => {
    setPageError(null);
    try {
      deleteShoppingItem(store, inventoryContext, activeHouseholdId, itemId);
      setDeletingId(null);
      if (editingId === itemId || buyingId === itemId) {
        clearForms();
      }
      reload();
    } catch (error) {
      setDeletingId(null);
      setPageError(shoppingErrorKey(error));
    }
  };

  const onRefresh = () => {
    setRefreshing(true);
    setPageError(null);
    try {
      refreshShoppingList(store, inventoryContext, activeHouseholdId);
      reload();
    } catch (error) {
      setPageError(shoppingErrorKey(error));
    } finally {
      setRefreshing(false);
    }
  };

  const buyingItem = buyingId !== null ? store.getShoppingItem(activeHouseholdId, buyingId) : null;
  const buyingActive =
    buyingItem !== null && buyingItem.status === 'PENDING' && buyingItem.deletedAt === null;

  const openBuy = (itemId: string) => {
    const item = store.getShoppingItem(activeHouseholdId, itemId);
    if (!item || item.status !== 'PENDING' || item.deletedAt !== null) {
      setPageError('shopping.errors.itemNotFound');
      return;
    }
    clearForms();
    setDeletingId(null);
    setPageError(null);
    setBuyingId(item.id);
    setBuyLocation(null);
    setBuyQuantity(formatMilliToQuantity(item.quantityMilli));
    setBuyProductChoice(null);
    setBuyNewName('');
    setBuyNewBarcode('');
    setBuyNewCatalogFoodId(null);
    setBuyNewFoodGroup(null);
    setBuyNewCatalogMode('auto');
    setBuyPurchasedOn('');
    setBuyPrintedExpiry('');
    setBuyExpiresOn('');
    setBuyExpiryTouched(false);
  };

  const buyIsNewProduct = buyingItem?.productId === null && buyProductChoice === 'new';
  const buyChosenProduct =
    buyingItem && buyingItem.productId !== null
      ? (products.find((product) => product.id === buyingItem.productId) ?? null)
      : buyProductChoice !== null && buyProductChoice !== 'new'
        ? (products.find((product) => product.id === buyProductChoice) ?? null)
        : null;
  const buyUnit: Unit = buyIsNewProduct
    ? (buyingItem?.unit ?? 'UNIT')
    : (buyChosenProduct?.defaultUnit ?? buyingItem?.unit ?? 'UNIT');
  const buyCatalogFoodId =
    buyingItem !== null && buyingItem.productId !== null
      ? (buyChosenProduct?.catalogFoodId ?? null)
      : buyIsNewProduct
        ? buyNewCatalogFoodId
        : (buyChosenProduct?.catalogFoodId ?? null);
  const buyFoodGroup = buyIsNewProduct ? buyNewFoodGroup : (buyChosenProduct?.foodGroup ?? null);

  const nowIso = inventoryContext.now();
  const previewExpiry: ExpiryCalculation | null =
    buyingActive && buyLocation !== null
      ? calculateExpiry(
          {
            kind: 'INGREDIENT',
            state: 'SEALED',
            location: buyLocation,
            catalogFoodId: buyCatalogFoodId,
            foodGroup: buyFoodGroup,
            purchasedOn: isValidIsoCalendarDate(buyPurchasedOn.trim())
              ? buyPurchasedOn.trim()
              : null,
            printedExpiry: isValidIsoCalendarDate(buyPrintedExpiry.trim())
              ? buyPrintedExpiry.trim()
              : null,
            createdAt: nowIso,
            locationSince: nowIso,
            openedAt: null,
            thawedAt: null,
          },
          getCatalogRepository(),
          household.timezone,
        )
      : null;
  const effectiveBuyExpiresOn = buyExpiryTouched
    ? buyExpiresOn
    : previewExpiry?.status === 'calculated'
      ? previewExpiry.expiresOn
      : '';
  const effectiveBuyExpirySource = buyExpiryTouched
    ? buyExpiresOn.trim().length > 0
      ? 'USER'
      : null
    : previewExpiry?.status === 'calculated'
      ? previewExpiry.expirySource
      : null;
  const showBuyMissingExpiry =
    previewExpiry !== null && !buyExpiryTouched && previewExpiry.status === 'missing';

  const onBuyNewNameChange = (value: string) => {
    setBuyNewName(value);
    setBuyErrors((previous) => ({ ...previous, newProductName: undefined }));
    setPageError(null);
    if (buyNewCatalogMode === 'auto') {
      const suggestion = suggestFoodForProductName(getCatalogRepository().listFoods(), value);
      setBuyNewCatalogFoodId(suggestion?.id ?? null);
      if (suggestion) {
        setBuyNewFoodGroup(suggestion.foodGroup);
      }
    }
  };

  const selectBuyNewFood = (food: FoodCatalogEntry) => {
    setBuyNewCatalogMode('manual');
    setBuyNewCatalogFoodId(food.id);
    setBuyNewFoodGroup(food.foodGroup);
  };

  const clearBuyNewFood = () => {
    setBuyNewCatalogMode('manual');
    setBuyNewCatalogFoodId(null);
  };

  const onConfirmBuy = () => {
    if (!buyingItem || !buyingActive) {
      setPageError('shopping.errors.itemNotFound');
      return;
    }
    const errors: BuyFormErrors = {};
    if (!validateShoppingLocation(buyLocation)) {
      errors.location = 'shopping.validation.locationRequired';
    }
    let quantityMilli: number | null = null;
    if (buyQuantity.trim().length === 0) {
      errors.quantity = 'inventory.validation.quantityRequired';
    } else {
      quantityMilli = parseQuantityToMilli(buyQuantity);
      if (quantityMilli === null) {
        errors.quantity = 'inventory.validation.quantityInvalid';
      }
    }
    if (buyingItem.productId === null) {
      if (buyProductChoice === null) {
        errors.product = 'shopping.validation.productRequired';
      } else if (buyProductChoice === 'new') {
        const productNameError = validateProductName(buyNewName);
        if (productNameError) {
          errors.newProductName = productNameError;
        }
        const barcodeError = validateBarcode(buyNewBarcode);
        if (barcodeError) {
          errors.newProductBarcode = barcodeError;
        }
      }
    }
    const today = nowIso.slice(0, 10);
    const validateDateField = (raw: string, field: string): string | null => {
      const trimmed = raw.trim();
      if (trimmed.length === 0) {
        return null;
      }
      if (!isReasonableIsoDate(trimmed, today)) {
        errors[field] = 'inventory.validation.dateInvalid';
        return null;
      }
      return trimmed;
    };
    const purchasedOn = validateDateField(buyPurchasedOn, 'purchasedOn');
    const printedExpiry = validateDateField(buyPrintedExpiry, 'printedExpiry');
    const manualExpiresOn = buyExpiryTouched ? validateDateField(buyExpiresOn, 'expiresOn') : null;
    if (
      purchasedOn !== null &&
      manualExpiresOn !== null &&
      manualExpiresOn < purchasedOn &&
      errors.expiresOn === undefined
    ) {
      errors.expiresOn = 'inventory.validation.expiresBeforePurchased';
    }
    setBuyErrors(errors);
    if (Object.values(errors).some((value) => value !== undefined) || quantityMilli === null) {
      return;
    }
    const input: BuyShoppingItemInput = {
      quantityMilli,
      location: buyLocation,
      purchasedOn,
      printedExpiry,
      expiresOn: buyExpiryTouched ? manualExpiresOn : null,
      expiryEdited: buyExpiryTouched,
      ...(buyingItem.productId === null
        ? buyProductChoice === 'new'
          ? {
              newProduct: {
                name: buyNewName,
                barcode: buyNewBarcode.trim().length === 0 ? null : buyNewBarcode,
                defaultUnit: buyingItem.unit,
                catalogFoodId: buyNewCatalogFoodId,
                foodGroup: buyNewFoodGroup,
                isPriority: false,
                minQuantityMilli: null,
              },
            }
          : { productId: buyProductChoice }
        : {}),
    };
    setSaving(true);
    setPageError(null);
    try {
      buyShoppingItem(store, inventoryContext, activeHouseholdId, buyingItem.id, input);
      clearForms();
      reload();
    } catch (error) {
      setPageError(shoppingErrorKey(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppScreen
      bottomNav={<AppBottomNav active="shopping" />}
      header={
        <HeroHeader
          title={t('shopping.title')}
          subtitle={t('shopping.subtitle', { household: household.name })}
          actions={
            <>
              <IconButton
                testID="shopping-prices"
                icon="chart-line"
                iconColor={theme.tokens.onPrimary}
                accessibilityLabel={t('prices.openFromShopping')}
                onPress={() => router.push('/prices')}
              />
              <IconButton
                testID="shopping-back"
                icon="arrow-left"
                iconColor={theme.tokens.onPrimary}
                accessibilityLabel={t('shopping.back')}
                onPress={() => router.back()}
              />
            </>
          }
        >
          {!isOnline ? (
            <NoticeBanner
              tone="info"
              testID="shopping-offline-notice"
              message={t('shopping.offlineNotice')}
            />
          ) : null}
        </HeroHeader>
      }
    >
      <View style={styles.actions}>
        <PillButton testID="shopping-new" variant="primary" icon="plus" onPress={openNewForm}>
          {t('shopping.newButton')}
        </PillButton>
        <PillButton
          testID="shopping-refresh"
          variant="outline"
          onPress={onRefresh}
          loading={refreshing}
          disabled={refreshing}
        >
          {refreshing ? t('shopping.recalculating') : t('shopping.refreshButton')}
        </PillButton>
      </View>

      {pageError ? (
        <AppText
          variant="bodySecondary"
          color={theme.tokens.dangerText}
          testID="shopping-error"
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
        >
          {t(pageError)}
        </AppText>
      ) : null}

      {buyingActive ? (
        <AppCard testID="buy-form" style={styles.form}>
          <AppText variant="sectionTitle">
            {t('shopping.buy.title', { name: buyingItem.name })}
          </AppText>
          <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
            {t('shopping.buy.subtitle')}
          </AppText>

          <AppText variant="sectionTitle">{t('shopping.buy.locationLabel')}</AppText>
          <View style={styles.chips}>
            {LOCATIONS.map((entry) => (
              <SelectableChip
                key={entry}
                testID={`buy-location-${entry}`}
                label={t(`inventory.locations.${entry}`)}
                selected={buyLocation === entry}
                onPress={() => {
                  setBuyLocation(entry);
                  setBuyErrors((previous) => ({ ...previous, location: undefined }));
                  setPageError(null);
                }}
                disabled={saving}
              />
            ))}
          </View>
          {buyErrors.location ? (
            <AppText
              variant="bodySecondary"
              color={theme.tokens.dangerText}
              testID="buy-location-error"
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
            >
              {t(buyErrors.location)}
            </AppText>
          ) : null}

          <FormField
            testID="buy-quantity"
            label={t('shopping.buy.quantityLabel')}
            value={buyQuantity}
            onChangeText={(value) => {
              setBuyQuantity(value);
              setBuyErrors((previous) => ({ ...previous, quantity: undefined }));
              setPageError(null);
            }}
            keyboardType="decimal-pad"
            errorText={buyErrors.quantity ? t(buyErrors.quantity) : null}
            errorTestID="buy-quantity-error"
            helperText={t('inventory.units.' + buyUnit)}
          />

          {buyingItem.productId === null ? (
            <>
              <AppText variant="sectionTitle">{t('shopping.buy.productLabel')}</AppText>
              <View style={styles.chips}>
                {products.map((product) => (
                  <SelectableChip
                    key={product.id}
                    testID={`buy-product-${product.id}`}
                    label={product.name}
                    selected={buyProductChoice === product.id}
                    onPress={() => {
                      setBuyProductChoice(product.id);
                      setBuyErrors((previous) => ({ ...previous, product: undefined }));
                      setPageError(null);
                    }}
                    disabled={saving}
                  />
                ))}
                <SelectableChip
                  testID="buy-product-new"
                  label={t('shopping.buy.productNew')}
                  selected={buyProductChoice === 'new'}
                  onPress={() => {
                    setBuyProductChoice('new');
                    setBuyErrors((previous) => ({ ...previous, product: undefined }));
                    setPageError(null);
                  }}
                  disabled={saving}
                />
              </View>
              {buyErrors.product ? (
                <AppText
                  variant="bodySecondary"
                  color={theme.tokens.dangerText}
                  testID="buy-product-error"
                  accessibilityRole="alert"
                  accessibilityLiveRegion="polite"
                >
                  {t(buyErrors.product)}
                </AppText>
              ) : null}
              {buyIsNewProduct ? (
                <>
                  <FormField
                    testID="buy-new-product-name"
                    label={t('inventory.item.productNameLabel')}
                    placeholder={t('inventory.item.productNamePlaceholder')}
                    value={buyNewName}
                    onChangeText={onBuyNewNameChange}
                    errorText={buyErrors.newProductName ? t(buyErrors.newProductName) : null}
                    errorTestID="buy-new-product-name-error"
                  />
                  <CatalogFoodPicker
                    testIDPrefix="buy-new-product"
                    selectedFoodId={buyNewCatalogFoodId}
                    mode={buyNewCatalogMode}
                    onSelect={selectBuyNewFood}
                    onClear={clearBuyNewFood}
                    disabled={saving}
                  />
                  <FoodGroupPicker
                    testIDPrefix="buy-new-product"
                    selected={buyNewFoodGroup}
                    onSelect={(group) => {
                      setBuyNewFoodGroup(group);
                      setBuyErrors((previous) => ({
                        ...previous,
                        newProductFoodGroup: undefined,
                      }));
                      setPageError(null);
                    }}
                    locked={buyNewCatalogFoodId !== null}
                    disabled={saving}
                  />
                  {buyErrors.newProductFoodGroup ? (
                    <AppText
                      variant="bodySecondary"
                      color={theme.tokens.dangerText}
                      testID="buy-new-product-food-group-error"
                      accessibilityRole="alert"
                      accessibilityLiveRegion="polite"
                    >
                      {t(buyErrors.newProductFoodGroup)}
                    </AppText>
                  ) : null}
                  <FormField
                    testID="buy-new-product-barcode"
                    label={t('inventory.item.productBarcodeLabel')}
                    value={buyNewBarcode}
                    onChangeText={(value) => {
                      setBuyNewBarcode(value);
                      setBuyErrors((previous) => ({
                        ...previous,
                        newProductBarcode: undefined,
                      }));
                      setPageError(null);
                    }}
                    autoCapitalize="none"
                    autoCorrect={false}
                    errorText={buyErrors.newProductBarcode ? t(buyErrors.newProductBarcode) : null}
                    errorTestID="buy-new-product-barcode-error"
                  />
                  <AppText
                    variant="bodySecondary"
                    color={theme.tokens.textMuted}
                    testID="buy-new-product-unit"
                  >
                    {t('shopping.buy.newProductUnit', {
                      unit: t(unitLabelKey(buyingItem.unit)),
                    })}
                  </AppText>
                </>
              ) : null}
            </>
          ) : null}

          <FormField
            testID="buy-purchased-on"
            label={t('inventory.item.purchasedOnLabel')}
            placeholder={t('inventory.item.datePlaceholder')}
            value={buyPurchasedOn}
            onChangeText={(value) => {
              setBuyPurchasedOn(value);
              setBuyErrors((previous) => ({ ...previous, purchasedOn: undefined }));
              setPageError(null);
            }}
            autoCapitalize="none"
            autoCorrect={false}
            errorText={buyErrors.purchasedOn ? t(buyErrors.purchasedOn) : null}
            errorTestID="buy-purchased-on-error"
          />

          <FormField
            testID="buy-printed-expiry"
            label={t('inventory.item.printedExpiryLabel')}
            placeholder={t('inventory.item.datePlaceholder')}
            value={buyPrintedExpiry}
            onChangeText={(value) => {
              setBuyPrintedExpiry(value);
              setBuyErrors((previous) => ({ ...previous, printedExpiry: undefined }));
              setPageError(null);
            }}
            autoCapitalize="none"
            autoCorrect={false}
            errorText={buyErrors.printedExpiry ? t(buyErrors.printedExpiry) : null}
            errorTestID="buy-printed-expiry-error"
          />

          <FormField
            testID="buy-expires-on"
            label={t('inventory.item.expiresOnLabel')}
            placeholder={t('inventory.item.datePlaceholder')}
            value={effectiveBuyExpiresOn}
            onChangeText={(value) => {
              setBuyExpiryTouched(true);
              setBuyExpiresOn(value);
              setBuyErrors((previous) => ({ ...previous, expiresOn: undefined }));
              setPageError(null);
            }}
            autoCapitalize="none"
            autoCorrect={false}
            errorText={buyErrors.expiresOn ? t(buyErrors.expiresOn) : null}
            errorTestID="buy-expires-on-error"
          />
          {effectiveBuyExpirySource ? (
            <AppText
              testID="buy-expiry-origin"
              variant="bodySecondary"
              color={theme.tokens.textMuted}
            >
              {t('inventory.item.expiryOriginLabel')}:{' '}
              {t(expirySourceLabelKey(effectiveBuyExpirySource))}
            </AppText>
          ) : null}
          {showBuyMissingExpiry ? (
            <AppText
              testID="buy-expiry-missing"
              variant="bodySecondary"
              color={theme.tokens.dangerText}
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
            >
              {t(
                previewExpiry?.status === 'missing' && previewExpiry.reason === 'missing_timestamp'
                  ? 'inventory.item.expiryMissingTimestamp'
                  : 'inventory.item.expiryMissingRule',
              )}
            </AppText>
          ) : null}
          {buyExpiryTouched ? (
            <PillButton
              testID="buy-expiry-recalculate"
              variant="text"
              compact
              onPress={() => {
                setBuyExpiryTouched(false);
                setBuyExpiresOn('');
                setBuyErrors((previous) => ({ ...previous, expiresOn: undefined }));
              }}
              disabled={saving}
            >
              {t('inventory.item.expiryRecalculate')}
            </PillButton>
          ) : null}

          <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
            {t('inventory.item.foodSafety')}
          </AppText>

          <PillButton
            testID="buy-confirm"
            variant="primary"
            onPress={onConfirmBuy}
            loading={saving}
            disabled={saving}
          >
            {t('shopping.buy.confirm')}
          </PillButton>
          <PillButton
            testID="buy-cancel"
            variant="text"
            onPress={() => {
              clearForms();
              setPageError(null);
            }}
            disabled={saving}
          >
            {t('shopping.buy.cancel')}
          </PillButton>
        </AppCard>
      ) : null}

      {formMode !== null ? (
        <AppCard testID="shopping-form" style={styles.form}>
          <AppText variant="sectionTitle">
            {formMode === 'edit' ? t('shopping.form.editTitle') : t('shopping.form.newTitle')}
          </AppText>

          <AppText variant="sectionTitle">{t('shopping.form.productLabel')}</AppText>
          <View style={styles.chips}>
            <SelectableChip
              testID="shopping-form-product-none"
              label={t('shopping.form.productNone')}
              selected={linkedProductId === null}
              onPress={() => selectLinkedProduct(null)}
              disabled={saving}
            />
            {products.map((product) => (
              <SelectableChip
                key={product.id}
                testID={`shopping-form-product-${product.id}`}
                label={product.name}
                selected={linkedProductId === product.id}
                onPress={() => selectLinkedProduct(product.id)}
                disabled={saving}
              />
            ))}
          </View>

          <FormField
            testID="shopping-form-name"
            label={t('shopping.form.nameLabel')}
            placeholder={t('shopping.form.namePlaceholder')}
            value={name}
            onChangeText={(value) => {
              setName(value);
              setFormErrors((previous) => ({ ...previous, name: undefined }));
              setPageError(null);
            }}
            errorText={formErrors.name ? t(formErrors.name) : null}
            errorTestID="shopping-form-name-error"
          />

          <FormField
            testID="shopping-form-quantity"
            label={t('shopping.form.quantityLabel')}
            placeholder={t('shopping.form.quantityPlaceholder')}
            value={quantity}
            onChangeText={(value) => {
              setQuantity(value);
              setFormErrors((previous) => ({ ...previous, quantity: undefined }));
              setPageError(null);
            }}
            keyboardType="decimal-pad"
            errorText={formErrors.quantity ? t(formErrors.quantity) : null}
            errorTestID="shopping-form-quantity-error"
          />

          <AppText variant="sectionTitle">{t('shopping.form.unitLabel')}</AppText>
          <View style={styles.chips}>
            {UNITS.map((entry) => (
              <SelectableChip
                key={entry}
                testID={`shopping-form-unit-${entry}`}
                label={t(unitLabelKey(entry))}
                selected={unit === entry}
                onPress={() => {
                  setUnit(entry);
                  setFormErrors((previous) => ({ ...previous, unit: undefined }));
                  setPageError(null);
                }}
                disabled={saving || (linkedProductId !== null && entry !== unit)}
              />
            ))}
          </View>
          {formErrors.unit ? (
            <AppText
              variant="bodySecondary"
              color={theme.tokens.dangerText}
              testID="shopping-form-unit-error"
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
            >
              {t(formErrors.unit)}
            </AppText>
          ) : null}

          <PillButton
            testID="shopping-form-save"
            variant="primary"
            onPress={onSaveManual}
            loading={saving}
            disabled={saving}
          >
            {t('shopping.form.save')}
          </PillButton>
          <PillButton
            testID="shopping-form-cancel"
            variant="text"
            onPress={() => {
              clearForms();
              setPageError(null);
            }}
            disabled={saving}
          >
            {t('shopping.form.cancel')}
          </PillButton>
        </AppCard>
      ) : null}

      {pendingItems.length === 0 ? (
        <EmptyState
          testID="shopping-empty"
          title={t('shopping.emptyTitle')}
          description={t('shopping.emptyBody')}
        />
      ) : (
        <View style={styles.list}>
          {pendingItems.map((item) => (
            <AppCard key={item.id} testID={`shopping-item-${item.id}`} style={styles.card}>
              <View style={styles.cardHeader}>
                <View style={styles.cardText}>
                  <AppText variant="itemTitle">{item.name}</AppText>
                  <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
                    {`${formatMilliToQuantity(item.quantityMilli)} ${t(unitLabelKey(item.unit))}`}
                  </AppText>
                </View>
                <Badge
                  tone={item.source === 'AUTO_PRIORITY' ? 'warning' : 'success'}
                  label={t(`shopping.sources.${item.source}`)}
                  labelTestID={`shopping-source-${item.id}`}
                />
              </View>
              <View style={styles.cardActions}>
                <PillButton
                  testID={`shopping-edit-${item.id}`}
                  compact
                  variant="text"
                  onPress={() => openEditForm(item.id)}
                >
                  {t('shopping.item.edit')}
                </PillButton>
                <PillButton
                  testID={`shopping-buy-${item.id}`}
                  compact
                  variant="primary"
                  onPress={() => openBuy(item.id)}
                >
                  {t('shopping.item.buy')}
                </PillButton>
                <PillButton
                  testID={`shopping-delete-${item.id}`}
                  compact
                  variant="dangerText"
                  onPress={() => {
                    setDeletingId((current) => (current === item.id ? null : item.id));
                    setPageError(null);
                  }}
                >
                  {t('shopping.item.delete')}
                </PillButton>
              </View>
              {deletingId === item.id ? (
                <View style={styles.confirm}>
                  <AppText variant="itemTitle">
                    {t('shopping.item.deleteConfirmTitle', { name: item.name })}
                  </AppText>
                  <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
                    {t('shopping.item.deleteConfirmBody')}
                  </AppText>
                  <View style={styles.cardActions}>
                    <PillButton
                      testID={`confirm-delete-shopping-${item.id}`}
                      variant="danger"
                      onPress={() => onDelete(item.id)}
                    >
                      {t('shopping.item.confirmDelete')}
                    </PillButton>
                    <PillButton
                      testID={`cancel-delete-shopping-${item.id}`}
                      variant="text"
                      onPress={() => setDeletingId(null)}
                    >
                      {t('shopping.item.cancelDelete')}
                    </PillButton>
                  </View>
                </View>
              ) : null}
            </AppCard>
          ))}
        </View>
      )}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs },
  form: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  list: { gap: spacing.sm },
  card: { gap: spacing.xs },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  cardText: { flex: 1, gap: 2 },
  cardActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xxs },
  confirm: { gap: spacing.xs, paddingTop: spacing.xxs },
});
