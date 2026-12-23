import { Redirect, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  Button,
  Card,
  HelperText,
  Surface,
  Switch,
  Text,
  TextInput,
  useTheme,
} from 'react-native-paper';
import { useTranslation } from 'react-i18next';

import { ScreenContainer } from '@/src/core/ui/ScreenContainer';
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
  const theme = useTheme();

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
    <ScreenContainer>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <Button testID="products-back" mode="text" onPress={() => router.back()}>
            {t('inventory.products.back')}
          </Button>
          <Text variant="labelMedium">{household.name}</Text>
        </View>
        <Text variant="headlineSmall">{t('inventory.products.title')}</Text>
        <Text variant="bodyMedium" style={styles.subtitle}>
          {t('inventory.products.subtitle')}
        </Text>
      </View>

      <Button testID="products-new" mode="contained" icon="plus" onPress={openCreate}>
        {t('inventory.products.newButton')}
      </Button>

      {pageError ? (
        <HelperText type="error" visible testID="products-error">
          {t(pageError)}
        </HelperText>
      ) : null}

      {formOpen ? (
        <Surface elevation={1} style={styles.form}>
          <Text variant="titleMedium">
            {editingId
              ? t('inventory.products.formEditTitle')
              : t('inventory.products.formNewTitle')}
          </Text>

          <TextInput
            testID="product-name"
            mode="outlined"
            label={t('inventory.products.nameLabel')}
            placeholder={t('inventory.products.namePlaceholder')}
            value={name}
            onChangeText={onNameChange}
            error={Boolean(formErrors.name)}
          />
          {formErrors.name ? (
            <HelperText type="error" visible testID="product-name-error">
              {t(formErrors.name)}
            </HelperText>
          ) : null}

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
            <HelperText type="error" visible testID="product-food-group-error">
              {t(formErrors.foodGroup)}
            </HelperText>
          ) : null}

          <TextInput
            testID="product-barcode"
            mode="outlined"
            label={t('inventory.products.barcodeLabel')}
            value={barcode}
            onChangeText={(value) => {
              setBarcode(value);
              setFormErrors((previous) => ({ ...previous, barcode: undefined }));
              setPageError(null);
            }}
            autoCapitalize="none"
            autoCorrect={false}
            error={Boolean(formErrors.barcode)}
          />
          {formErrors.barcode ? (
            <HelperText type="error" visible testID="product-barcode-error">
              {t(formErrors.barcode)}
            </HelperText>
          ) : null}

          <Text variant="titleSmall">{t('inventory.products.unitLabel')}</Text>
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
            <HelperText type="error" visible>
              {t(formErrors.defaultUnit)}
            </HelperText>
          ) : null}

          <View style={styles.priorityRow}>
            <Text variant="titleSmall">{t('inventory.products.priorityLabel')}</Text>
            <Switch
              testID="product-priority"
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
            <>
              <TextInput
                testID="product-min-quantity"
                mode="outlined"
                label={t('inventory.products.minQuantityLabel')}
                placeholder={t('inventory.products.minQuantityPlaceholder')}
                value={minQuantity}
                onChangeText={(value) => {
                  setMinQuantity(value);
                  setFormErrors((previous) => ({ ...previous, minQuantity: undefined }));
                  setPageError(null);
                }}
                keyboardType="decimal-pad"
                error={Boolean(formErrors.minQuantity)}
              />
              {formErrors.minQuantity ? (
                <HelperText type="error" visible testID="product-min-quantity-error">
                  {t(formErrors.minQuantity)}
                </HelperText>
              ) : (
                <HelperText type="info" visible>
                  {t('inventory.products.minQuantityHelper', { unit: t(unitLabelKey(unit)) })}
                </HelperText>
              )}
            </>
          ) : null}

          <Button
            testID="product-save"
            mode="contained"
            onPress={onSave}
            loading={saving}
            disabled={saving}
          >
            {t('inventory.products.save')}
          </Button>
          <Button testID="product-cancel" mode="text" onPress={resetForm} disabled={saving}>
            {t('inventory.products.cancel')}
          </Button>
        </Surface>
      ) : null}

      {products.length === 0 ? (
        <Surface elevation={1} style={styles.empty} testID="products-empty">
          <Text variant="titleMedium">{t('inventory.products.emptyTitle')}</Text>
          <Text variant="bodyMedium" style={styles.subtitle}>
            {t('inventory.products.emptyBody')}
          </Text>
        </Surface>
      ) : (
        <View style={styles.list}>
          {products.map((product) => (
            <Card key={product.id} mode="outlined" testID={`product-${product.id}`}>
              <Card.Content style={styles.cardContent}>
                <Text variant="titleMedium">{product.name}</Text>
                <Text variant="bodySmall" style={styles.subtitle}>
                  {t(unitLabelKey(product.defaultUnit))}
                  {product.barcode ? ` · ${product.barcode}` : ''}
                </Text>
                {product.isPriority && product.minQuantityMilli !== null ? (
                  <Text testID={`product-priority-badge-${product.id}`} variant="labelMedium">
                    {t('inventory.products.priorityBadge', {
                      quantity: formatMilliToQuantity(product.minQuantityMilli),
                      unit: t(unitLabelKey(product.defaultUnit)),
                    })}
                  </Text>
                ) : null}
                <View style={styles.cardActions}>
                  <Button
                    testID={`product-edit-${product.id}`}
                    compact
                    mode="text"
                    onPress={() => openEdit(product)}
                  >
                    {t('inventory.products.edit')}
                  </Button>
                  <Button
                    testID={`product-delete-${product.id}`}
                    compact
                    mode="text"
                    textColor={theme.colors.error}
                    onPress={() => {
                      setDeletingId((current) => (current === product.id ? null : product.id));
                      setPageError(null);
                    }}
                  >
                    {t('inventory.products.delete')}
                  </Button>
                </View>
                {deletingId === product.id ? (
                  <View style={styles.confirm}>
                    <Text variant="titleSmall">
                      {t('inventory.products.deleteConfirm', { name: product.name })}
                    </Text>
                    <Text variant="bodySmall">{t('inventory.products.deleteConfirmBody')}</Text>
                    <View style={styles.cardActions}>
                      <Button
                        testID="confirm-delete-product"
                        mode="contained"
                        buttonColor={theme.colors.error}
                        textColor={theme.colors.onError}
                        onPress={() => onDelete(product.id)}
                      >
                        {t('inventory.products.confirmDelete')}
                      </Button>
                      <Button
                        testID="cancel-delete-product"
                        mode="text"
                        onPress={() => setDeletingId(null)}
                      >
                        {t('inventory.products.cancel')}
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
  subtitle: { opacity: 0.75 },
  form: { padding: 16, borderRadius: 16, gap: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  priorityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  empty: { padding: 20, borderRadius: 16, gap: 8 },
  list: { gap: 12 },
  cardContent: { gap: 6 },
  cardActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  confirm: { gap: 8, paddingTop: 4 },
});
