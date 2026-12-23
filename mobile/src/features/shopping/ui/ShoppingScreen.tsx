import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Card, HelperText, Surface, Text, TextInput, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';

import { ScreenContainer } from '@/src/core/ui/ScreenContainer';
import { useIsOnline } from '@/src/core/network/useIsOnline';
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
  const theme = useTheme();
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
    <ScreenContainer>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <Button testID="shopping-back" mode="text" onPress={() => router.back()}>
            {t('shopping.back')}
          </Button>
          <Text variant="labelMedium">{household.name}</Text>
        </View>
        <Text variant="headlineSmall">{t('shopping.title')}</Text>
        <Text variant="bodyMedium" style={styles.muted}>
          {t('shopping.subtitle', { household: household.name })}
        </Text>
        {!isOnline ? (
          <Surface
            elevation={0}
            style={[styles.notice, { backgroundColor: theme.colors.secondaryContainer }]}
          >
            <Text variant="bodySmall" testID="shopping-offline-notice">
              {t('shopping.offlineNotice')}
            </Text>
          </Surface>
        ) : null}
      </View>

      <View style={styles.actions}>
        <Button testID="shopping-new" mode="contained" icon="plus" onPress={openNewForm}>
          {t('shopping.newButton')}
        </Button>
        <Button
          testID="shopping-refresh"
          mode="outlined"
          onPress={onRefresh}
          loading={refreshing}
          disabled={refreshing}
        >
          {refreshing ? t('shopping.recalculating') : t('shopping.refreshButton')}
        </Button>
      </View>

      {pageError ? (
        <HelperText type="error" visible testID="shopping-error">
          {t(pageError)}
        </HelperText>
      ) : null}

      {buyingActive ? (
        <Surface elevation={1} style={styles.form} testID="buy-form">
          <Text variant="titleMedium">{t('shopping.buy.title', { name: buyingItem.name })}</Text>
          <Text variant="bodySmall" style={styles.muted}>
            {t('shopping.buy.subtitle')}
          </Text>

          <Text variant="titleSmall">{t('shopping.buy.locationLabel')}</Text>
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
            <HelperText type="error" visible testID="buy-location-error">
              {t(buyErrors.location)}
            </HelperText>
          ) : null}

          <TextInput
            testID="buy-quantity"
            mode="outlined"
            label={t('shopping.buy.quantityLabel')}
            value={buyQuantity}
            onChangeText={(value) => {
              setBuyQuantity(value);
              setBuyErrors((previous) => ({ ...previous, quantity: undefined }));
              setPageError(null);
            }}
            keyboardType="decimal-pad"
            error={Boolean(buyErrors.quantity)}
          />
          {buyErrors.quantity ? (
            <HelperText type="error" visible testID="buy-quantity-error">
              {t(buyErrors.quantity)}
            </HelperText>
          ) : (
            <HelperText type="info" visible>
              {t('inventory.units.' + buyUnit)}
            </HelperText>
          )}

          {buyingItem.productId === null ? (
            <>
              <Text variant="titleSmall">{t('shopping.buy.productLabel')}</Text>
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
                <HelperText type="error" visible testID="buy-product-error">
                  {t(buyErrors.product)}
                </HelperText>
              ) : null}
              {buyIsNewProduct ? (
                <>
                  <TextInput
                    testID="buy-new-product-name"
                    mode="outlined"
                    label={t('inventory.item.productNameLabel')}
                    placeholder={t('inventory.item.productNamePlaceholder')}
                    value={buyNewName}
                    onChangeText={onBuyNewNameChange}
                    error={Boolean(buyErrors.newProductName)}
                  />
                  {buyErrors.newProductName ? (
                    <HelperText type="error" visible testID="buy-new-product-name-error">
                      {t(buyErrors.newProductName)}
                    </HelperText>
                  ) : null}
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
                      setBuyErrors((previous) => ({ ...previous, newProductFoodGroup: undefined }));
                      setPageError(null);
                    }}
                    locked={buyNewCatalogFoodId !== null}
                    disabled={saving}
                  />
                  {buyErrors.newProductFoodGroup ? (
                    <HelperText type="error" visible testID="buy-new-product-food-group-error">
                      {t(buyErrors.newProductFoodGroup)}
                    </HelperText>
                  ) : null}
                  <TextInput
                    testID="buy-new-product-barcode"
                    mode="outlined"
                    label={t('inventory.item.productBarcodeLabel')}
                    value={buyNewBarcode}
                    onChangeText={(value) => {
                      setBuyNewBarcode(value);
                      setBuyErrors((previous) => ({ ...previous, newProductBarcode: undefined }));
                      setPageError(null);
                    }}
                    autoCapitalize="none"
                    autoCorrect={false}
                    error={Boolean(buyErrors.newProductBarcode)}
                  />
                  {buyErrors.newProductBarcode ? (
                    <HelperText type="error" visible testID="buy-new-product-barcode-error">
                      {t(buyErrors.newProductBarcode)}
                    </HelperText>
                  ) : null}
                  <HelperText type="info" visible testID="buy-new-product-unit">
                    {t('shopping.buy.newProductUnit', {
                      unit: t(unitLabelKey(buyingItem.unit)),
                    })}
                  </HelperText>
                </>
              ) : null}
            </>
          ) : null}

          <TextInput
            testID="buy-purchased-on"
            mode="outlined"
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
            error={Boolean(buyErrors.purchasedOn)}
          />
          {buyErrors.purchasedOn ? (
            <HelperText type="error" visible testID="buy-purchased-on-error">
              {t(buyErrors.purchasedOn)}
            </HelperText>
          ) : null}

          <TextInput
            testID="buy-printed-expiry"
            mode="outlined"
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
            error={Boolean(buyErrors.printedExpiry)}
          />
          {buyErrors.printedExpiry ? (
            <HelperText type="error" visible testID="buy-printed-expiry-error">
              {t(buyErrors.printedExpiry)}
            </HelperText>
          ) : null}

          <TextInput
            testID="buy-expires-on"
            mode="outlined"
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
            error={Boolean(buyErrors.expiresOn)}
          />
          {buyErrors.expiresOn ? (
            <HelperText type="error" visible testID="buy-expires-on-error">
              {t(buyErrors.expiresOn)}
            </HelperText>
          ) : null}
          {effectiveBuyExpirySource ? (
            <Text testID="buy-expiry-origin" variant="bodySmall">
              {t('inventory.item.expiryOriginLabel')}:{' '}
              {t(expirySourceLabelKey(effectiveBuyExpirySource))}
            </Text>
          ) : null}
          {showBuyMissingExpiry ? (
            <HelperText type="error" visible testID="buy-expiry-missing">
              {t(
                previewExpiry?.status === 'missing' && previewExpiry.reason === 'missing_timestamp'
                  ? 'inventory.item.expiryMissingTimestamp'
                  : 'inventory.item.expiryMissingRule',
              )}
            </HelperText>
          ) : null}
          {buyExpiryTouched ? (
            <Button
              testID="buy-expiry-recalculate"
              mode="text"
              compact
              onPress={() => {
                setBuyExpiryTouched(false);
                setBuyExpiresOn('');
                setBuyErrors((previous) => ({ ...previous, expiresOn: undefined }));
              }}
              disabled={saving}
            >
              {t('inventory.item.expiryRecalculate')}
            </Button>
          ) : null}

          <Text variant="bodySmall" style={styles.muted}>
            {t('inventory.item.foodSafety')}
          </Text>

          <Button
            testID="buy-confirm"
            mode="contained"
            onPress={onConfirmBuy}
            loading={saving}
            disabled={saving}
          >
            {t('shopping.buy.confirm')}
          </Button>
          <Button
            testID="buy-cancel"
            mode="text"
            onPress={() => {
              clearForms();
              setPageError(null);
            }}
            disabled={saving}
          >
            {t('shopping.buy.cancel')}
          </Button>
        </Surface>
      ) : null}

      {formMode !== null ? (
        <Surface elevation={1} style={styles.form} testID="shopping-form">
          <Text variant="titleMedium">
            {formMode === 'edit' ? t('shopping.form.editTitle') : t('shopping.form.newTitle')}
          </Text>

          <Text variant="titleSmall">{t('shopping.form.productLabel')}</Text>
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

          <TextInput
            testID="shopping-form-name"
            mode="outlined"
            label={t('shopping.form.nameLabel')}
            placeholder={t('shopping.form.namePlaceholder')}
            value={name}
            onChangeText={(value) => {
              setName(value);
              setFormErrors((previous) => ({ ...previous, name: undefined }));
              setPageError(null);
            }}
            error={Boolean(formErrors.name)}
          />
          {formErrors.name ? (
            <HelperText type="error" visible testID="shopping-form-name-error">
              {t(formErrors.name)}
            </HelperText>
          ) : null}

          <TextInput
            testID="shopping-form-quantity"
            mode="outlined"
            label={t('shopping.form.quantityLabel')}
            placeholder={t('shopping.form.quantityPlaceholder')}
            value={quantity}
            onChangeText={(value) => {
              setQuantity(value);
              setFormErrors((previous) => ({ ...previous, quantity: undefined }));
              setPageError(null);
            }}
            keyboardType="decimal-pad"
            error={Boolean(formErrors.quantity)}
          />
          {formErrors.quantity ? (
            <HelperText type="error" visible testID="shopping-form-quantity-error">
              {t(formErrors.quantity)}
            </HelperText>
          ) : null}

          <Text variant="titleSmall">{t('shopping.form.unitLabel')}</Text>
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
            <HelperText type="error" visible>
              {t(formErrors.unit)}
            </HelperText>
          ) : null}

          <Button
            testID="shopping-form-save"
            mode="contained"
            onPress={onSaveManual}
            loading={saving}
            disabled={saving}
          >
            {t('shopping.form.save')}
          </Button>
          <Button
            testID="shopping-form-cancel"
            mode="text"
            onPress={() => {
              clearForms();
              setPageError(null);
            }}
            disabled={saving}
          >
            {t('shopping.form.cancel')}
          </Button>
        </Surface>
      ) : null}

      {pendingItems.length === 0 ? (
        <Surface elevation={1} style={styles.empty} testID="shopping-empty">
          <Text variant="titleMedium">{t('shopping.emptyTitle')}</Text>
          <Text variant="bodyMedium" style={styles.muted}>
            {t('shopping.emptyBody')}
          </Text>
        </Surface>
      ) : (
        <View style={styles.list}>
          {pendingItems.map((item) => (
            <Card key={item.id} mode="outlined" testID={`shopping-item-${item.id}`}>
              <Card.Content style={styles.cardContent}>
                <Text variant="titleMedium">{item.name}</Text>
                <Text variant="bodyMedium">
                  {formatMilliToQuantity(item.quantityMilli)} {t(unitLabelKey(item.unit))}
                </Text>
                <Text testID={`shopping-source-${item.id}`} variant="labelMedium">
                  {t(`shopping.sources.${item.source}`)}
                </Text>
                <View style={styles.cardActions}>
                  <Button
                    testID={`shopping-edit-${item.id}`}
                    compact
                    mode="text"
                    onPress={() => openEditForm(item.id)}
                  >
                    {t('shopping.item.edit')}
                  </Button>
                  <Button
                    testID={`shopping-buy-${item.id}`}
                    compact
                    mode="outlined"
                    onPress={() => openBuy(item.id)}
                  >
                    {t('shopping.item.buy')}
                  </Button>
                  <Button
                    testID={`shopping-delete-${item.id}`}
                    compact
                    mode="text"
                    textColor={theme.colors.error}
                    onPress={() => {
                      setDeletingId((current) => (current === item.id ? null : item.id));
                      setPageError(null);
                    }}
                  >
                    {t('shopping.item.delete')}
                  </Button>
                </View>
                {deletingId === item.id ? (
                  <View style={styles.confirm}>
                    <Text variant="titleSmall">
                      {t('shopping.item.deleteConfirmTitle', { name: item.name })}
                    </Text>
                    <Text variant="bodySmall">{t('shopping.item.deleteConfirmBody')}</Text>
                    <View style={styles.cardActions}>
                      <Button
                        testID={`confirm-delete-shopping-${item.id}`}
                        mode="contained"
                        buttonColor={theme.colors.error}
                        textColor={theme.colors.onError}
                        onPress={() => onDelete(item.id)}
                      >
                        {t('shopping.item.confirmDelete')}
                      </Button>
                      <Button
                        testID={`cancel-delete-shopping-${item.id}`}
                        mode="text"
                        onPress={() => setDeletingId(null)}
                      >
                        {t('shopping.item.cancelDelete')}
                      </Button>
                    </View>
                  </View>
                ) : null}
              </Card.Content>
            </Card>
          ))}
        </View>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: { gap: 4 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  muted: { opacity: 0.75 },
  notice: { padding: 10, borderRadius: 12 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  form: { padding: 16, borderRadius: 16, gap: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  empty: { padding: 20, borderRadius: 16, gap: 8 },
  list: { gap: 12 },
  cardContent: { gap: 6 },
  cardActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  confirm: { gap: 8, paddingTop: 4 },
});
