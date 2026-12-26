import { Redirect, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Switch } from 'react-native-paper';
import { useTranslation } from 'react-i18next';

import { AppIconButton as IconButton } from '@/src/core/ui/AppIconButton';
import { AppCard } from '@/src/core/ui/AppCard';
import { AppScreen } from '@/src/core/ui/AppScreen';
import { AppText } from '@/src/core/ui/AppText';
import { Badge } from '@/src/core/ui/Badge';
import { EmptyState } from '@/src/core/ui/StateViews';
import { FormField } from '@/src/core/ui/FormField';
import { HeroHeader } from '@/src/core/ui/HeroHeader';
import { PillButton } from '@/src/core/ui/PillButton';
import { useAppTheme } from '@/src/core/ui/theme';
import { spacing } from '@/src/core/ui/tokens';
import { useSessionStore } from '@/src/features/auth/data/sessionStore';
import type { FoodGroup } from '@/src/features/catalog/domain/catalog';
import { suggestFoodForProductName } from '@/src/features/catalog/domain/foodSuggestion';
import { listCachedHouseholds } from '@/src/features/household/data/householdRepository';
import { inventoryErrorKey } from '@/src/features/inventory/domain/errors';
import { unitLabelKey } from '@/src/features/inventory/domain/labels';
import { formatMilliToQuantity } from '@/src/features/inventory/domain/quantity';
import { UNITS, type Product, type Unit } from '@/src/features/inventory/domain/types';
import {
  createProduct,
  deleteProduct,
  updateProduct,
} from '@/src/features/inventory/domain/useCases';
import {
  hasFormErrors,
  normalizeProductForm,
  validateProductForm,
  type FormErrors,
  type ProductFormField,
  type ProductFormValues,
} from '@/src/features/inventory/domain/validation';
import { CatalogFoodPicker } from '@/src/features/inventory/ui/CatalogFoodPicker';
import { FoodGroupPicker } from '@/src/features/inventory/ui/FoodGroupPicker';
import { SelectableChip } from '@/src/features/inventory/ui/SelectableChip';
import {
  getAppDatabase,
  getCatalogRepository,
  getInventoryStore,
  inventoryContext,
} from '@/src/services';

export default function ProductsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const theme = useAppTheme();

  const activeHouseholdId = useSessionStore((state) => state.activeHouseholdId);
  const store = getInventoryStore();

  const [refreshToken, setRefreshToken] = useState(0);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [barcode, setBarcode] = useState('');
  const [unit, setUnit] = useState<Unit>('UNIT');
  const [catalogFoodId, setCatalogFoodId] = useState<string | null>(null);
  const [foodGroup, setFoodGroup] = useState<FoodGroup | null>(null);
  const [catalogMode, setCatalogMode] = useState<'auto' | 'manual'>('auto');
  const [isPriority, setIsPriority] = useState(false);
  const [minQuantity, setMinQuantity] = useState('');
  const [formErrors, setFormErrors] = useState<FormErrors<ProductFormField>>({});
  const [pageError, setPageError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const household = useMemo(() => {
    if (!activeHouseholdId) {
      return null;
    }
    return (
      listCachedHouseholds(getAppDatabase()).find((item) => item.id === activeHouseholdId) ?? null
    );
  }, [activeHouseholdId]);

  const products = useMemo(() => {
    if (!activeHouseholdId) {
      return [];
    }
    void refreshToken;
    return store.listProducts(activeHouseholdId);
  }, [activeHouseholdId, store, refreshToken]);

  if (!activeHouseholdId || !household) {
    return <Redirect href="/households" />;
  }

  const reload = () => setRefreshToken((value) => value + 1);

  const resetForm = () => {
    setFormOpen(false);
    setEditingId(null);
    setName('');
    setBarcode('');
    setUnit('UNIT');
    setCatalogFoodId(null);
    setFoodGroup(null);
    setCatalogMode('auto');
    setIsPriority(false);
    setMinQuantity('');
    setFormErrors({});
  };

  const openCreate = () => {
    resetForm();
    setPageError(null);
    setDeletingId(null);
    setFormOpen(true);
  };

  const openEdit = (product: Product) => {
    setPageError(null);
    setDeletingId(null);
    setEditingId(product.id);
    setName(product.name);
    setBarcode(product.barcode ?? '');
    setUnit(product.defaultUnit);
    setCatalogFoodId(product.catalogFoodId);
    setFoodGroup(product.foodGroup);
    setCatalogMode(product.catalogFoodId ? 'manual' : 'auto');
    setIsPriority(product.isPriority);
    setMinQuantity(
      product.minQuantityMilli !== null ? formatMilliToQuantity(product.minQuantityMilli) : '',
    );
    setFormErrors({});
    setFormOpen(true);
  };

  const onNameChange = (value: string) => {
    setName(value);
    setFormErrors((previous) => ({ ...previous, name: undefined }));
    setPageError(null);
    if (catalogMode === 'auto') {
      const suggestion = suggestFoodForProductName(getCatalogRepository().listFoods(), value);
      setCatalogFoodId(suggestion?.id ?? null);
      if (suggestion) {
        setFoodGroup(suggestion.foodGroup);
      }
    }
  };

  const onSave = () => {
    const values: ProductFormValues = {
      name,
      barcode,
      defaultUnit: unit,
      catalogFoodId,
      foodGroup,
      isPriority,
      minQuantity,
    };
    const errors = validateProductForm(values);
    setFormErrors(errors);
    if (hasFormErrors(errors)) {
      return;
    }
    setSaving(true);
    setPageError(null);
    try {
      const input = normalizeProductForm(values);
      if (editingId) {
        updateProduct(store, inventoryContext, activeHouseholdId, editingId, input);
      } else {
        createProduct(store, inventoryContext, activeHouseholdId, input);
      }
      resetForm();
      reload();
    } catch (error) {
      setPageError(inventoryErrorKey(error));
    } finally {
      setSaving(false);
    }
  };

  const onDelete = (productId: string) => {
    setPageError(null);
    try {
      deleteProduct(store, inventoryContext, activeHouseholdId, productId);
      setDeletingId(null);
      reload();
    } catch (error) {
      setDeletingId(null);
      setPageError(inventoryErrorKey(error));
    }
  };

  return (
    <AppScreen
      header={
        <HeroHeader
          title={t('inventory.products.title')}
          actions={
            <IconButton
              testID="products-back"
              icon="arrow-left"
              iconColor={theme.tokens.onPrimary}
              accessibilityLabel={t('inventory.products.back')}
              onPress={() => router.back()}
            />
          }
        />
      }
    >
      <PillButton
        testID="products-new"
        variant="primary"
        icon="plus"
        onPress={openCreate}
        style={styles.alignStretch}
      >
        {t('inventory.products.newButton')}
      </PillButton>

      {pageError ? (
        <AppText
          variant="bodySecondary"
          color={theme.tokens.dangerText}
          testID="products-error"
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
        >
          {t(pageError)}
        </AppText>
      ) : null}

      {formOpen ? (
        <AppCard style={styles.form}>
          <AppText variant="sectionTitle">
            {editingId
              ? t('inventory.products.formEditTitle')
              : t('inventory.products.formNewTitle')}
          </AppText>

          <FormField
            testID="product-name"
            label={t('inventory.products.nameLabel')}
            placeholder={t('inventory.products.namePlaceholder')}
            value={name}
            onChangeText={onNameChange}
            errorText={formErrors.name ? t(formErrors.name) : null}
            errorTestID="product-name-error"
          />

          <CatalogFoodPicker
            testIDPrefix="product"
            selectedFoodId={catalogFoodId}
            mode={catalogMode}
            onSelect={(food) => {
              setCatalogFoodId(food.id);
              setFoodGroup(food.foodGroup);
              setCatalogMode('manual');
            }}
            onClear={() => {
              setCatalogFoodId(null);
              setCatalogMode('manual');
            }}
            disabled={saving}
          />
          <FoodGroupPicker
            testIDPrefix="product"
            selected={foodGroup}
            onSelect={(group) => {
              setFoodGroup(group);
              setFormErrors((previous) => ({ ...previous, foodGroup: undefined }));
            }}
            locked={catalogFoodId !== null}
            disabled={saving}
          />
          {formErrors.foodGroup ? (
            <AppText
              variant="bodySecondary"
              color={theme.tokens.dangerText}
              testID="product-food-group-error"
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
            >
              {t(formErrors.foodGroup)}
            </AppText>
          ) : null}

          <FormField
            testID="product-barcode"
            label={t('inventory.products.barcodeLabel')}
            value={barcode}
            onChangeText={(value) => {
              setBarcode(value);
              setFormErrors((previous) => ({ ...previous, barcode: undefined }));
              setPageError(null);
            }}
            autoCapitalize="none"
            autoCorrect={false}
            errorText={formErrors.barcode ? t(formErrors.barcode) : null}
            errorTestID="product-barcode-error"
          />

          <AppText variant="sectionTitle">{t('inventory.products.unitLabel')}</AppText>
          <View style={styles.chips}>
            {UNITS.map((entry) => (
              <SelectableChip
                key={entry}
                testID={`product-unit-${entry}`}
                label={t(unitLabelKey(entry))}
                selected={unit === entry}
                onPress={() => {
                  setUnit(entry);
                  setFormErrors((previous) => ({ ...previous, defaultUnit: undefined }));
                }}
                disabled={saving}
              />
            ))}
          </View>
          {formErrors.defaultUnit ? (
            <AppText
              variant="bodySecondary"
              color={theme.tokens.dangerText}
              testID="product-default-unit-error"
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
            >
              {t(formErrors.defaultUnit)}
            </AppText>
          ) : null}

          <View style={styles.priorityRow}>
            <AppText variant="sectionTitle">{t('inventory.products.priorityLabel')}</AppText>
            <Switch
              testID="product-priority"
              accessibilityLabel={t('inventory.products.priorityLabel')}
              value={isPriority}
              onValueChange={(value) => {
                setIsPriority(value);
                if (!value) {
                  setMinQuantity('');
                }
                setFormErrors((previous) => ({ ...previous, minQuantity: undefined }));
                setPageError(null);
              }}
              disabled={saving}
            />
          </View>
          {isPriority ? (
            <FormField
              testID="product-min-quantity"
              label={t('inventory.products.minQuantityLabel')}
              placeholder={t('inventory.products.minQuantityPlaceholder')}
              value={minQuantity}
              onChangeText={(value) => {
                setMinQuantity(value);
                setFormErrors((previous) => ({ ...previous, minQuantity: undefined }));
                setPageError(null);
              }}
              keyboardType="decimal-pad"
              errorText={formErrors.minQuantity ? t(formErrors.minQuantity) : null}
              errorTestID="product-min-quantity-error"
              helperText={t('inventory.products.minQuantityHelper', {
                unit: t(unitLabelKey(unit)),
              })}
            />
          ) : null}

          <PillButton
            testID="product-save"
            variant="primary"
            onPress={onSave}
            loading={saving}
            disabled={saving}
          >
            {t('inventory.products.save')}
          </PillButton>
          <PillButton testID="product-cancel" variant="text" onPress={resetForm} disabled={saving}>
            {t('inventory.products.cancel')}
          </PillButton>
        </AppCard>
      ) : null}

      {products.length === 0 ? (
        <EmptyState
          testID="products-empty"
          title={t('inventory.products.emptyTitle')}
          description={t('inventory.products.emptyBody')}
        />
      ) : (
        <View style={styles.list}>
          {products.map((product) => (
            <AppCard key={product.id} testID={`product-${product.id}`} style={styles.card}>
              <AppText variant="itemTitle">{product.name}</AppText>
              <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
                {t(unitLabelKey(product.defaultUnit))}
                {product.barcode ? ` · ${product.barcode}` : ''}
              </AppText>
              {product.isPriority && product.minQuantityMilli !== null ? (
                <Badge
                  tone="warning"
                  label={t('inventory.products.priorityBadge', {
                    quantity: formatMilliToQuantity(product.minQuantityMilli),
                    unit: t(unitLabelKey(product.defaultUnit)),
                  })}
                  labelTestID={`product-priority-badge-${product.id}`}
                />
              ) : null}
              <View style={styles.cardActions}>
                <PillButton
                  testID={`product-edit-${product.id}`}
                  compact
                  variant="text"
                  onPress={() => openEdit(product)}
                >
                  {t('inventory.products.edit')}
                </PillButton>
                <PillButton
                  testID={`product-delete-${product.id}`}
                  compact
                  variant="dangerText"
                  onPress={() => {
                    setDeletingId((current) => (current === product.id ? null : product.id));
                    setPageError(null);
                  }}
                >
                  {t('inventory.products.delete')}
                </PillButton>
              </View>
              {deletingId === product.id ? (
                <View style={styles.confirm}>
                  <AppText variant="itemTitle">
                    {t('inventory.products.deleteConfirm', { name: product.name })}
                  </AppText>
                  <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
                    {t('inventory.products.deleteConfirmBody')}
                  </AppText>
                  <View style={styles.cardActions}>
                    <PillButton
                      testID="confirm-delete-product"
                      variant="danger"
                      onPress={() => onDelete(product.id)}
                    >
                      {t('inventory.products.confirmDelete')}
                    </PillButton>
                    <PillButton
                      testID="cancel-delete-product"
                      variant="text"
                      onPress={() => setDeletingId(null)}
                    >
                      {t('inventory.products.cancel')}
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
  alignStretch: { alignSelf: 'stretch' },
  form: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  priorityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  list: { gap: spacing.sm },
  card: { gap: spacing.xxs },
  cardActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xxs },
  confirm: { gap: spacing.xs, paddingTop: spacing.xxs },
});
