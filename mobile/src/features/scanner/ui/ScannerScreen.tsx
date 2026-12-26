import { CameraView, useCameraPermissions } from 'expo-camera';
import { Redirect, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { AppIconButton as IconButton } from '@/src/core/ui/AppIconButton';
import { useTranslation } from 'react-i18next';

import { useIsOnline } from '@/src/core/network/useIsOnline';
import { AppCard } from '@/src/core/ui/AppCard';
import { AppScreen } from '@/src/core/ui/AppScreen';
import { AppText } from '@/src/core/ui/AppText';
import { HeroHeader } from '@/src/core/ui/HeroHeader';
import { PillButton } from '@/src/core/ui/PillButton';
import { NoticeBanner } from '@/src/core/ui/StateViews';
import { useAppTheme } from '@/src/core/ui/theme';
import { spacing } from '@/src/core/ui/tokens';
import { useSessionStore } from '@/src/features/auth/data/sessionStore';
import {
  SCANNER_BARCODE_TYPES,
  lookupRemoteBarcode,
  resolveScannedBarcode,
  type BarcodeProductLookup,
  type ScannerFallbackReason,
} from '@/src/features/scanner/domain/barcode';
import { getBarcodeApi, getInventoryStore } from '@/src/services';

type ScannerPhase = 'scanning' | 'looking_up' | 'invalid' | 'camera_error';

function itemParamsForProduct(product: BarcodeProductLookup): Record<string, string> {
  const params: Record<string, string> = {
    name: product.name,
    barcode: product.barcode,
    unit: product.defaultUnit,
  };
  if (product.catalogFoodId !== null) {
    params.catalogFoodId = product.catalogFoodId;
  }
  if (product.foodGroup !== null) {
    params.foodGroup = product.foodGroup;
  }
  return params;
}

function itemParamsForManual(
  barcode: string,
  reason: ScannerFallbackReason,
): Record<string, string> {
  return { barcode, notice: reason };
}

export default function ScannerScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const theme = useAppTheme();
  const isOnline = useIsOnline();
  const activeHouseholdId = useSessionStore((state) => state.activeHouseholdId);
  const [permission, requestPermission] = useCameraPermissions();
  const [phase, setPhase] = useState<ScannerPhase>('scanning');
  const [loaderKey, setLoaderKey] = useState('scanner.loadingRemote');
  const [cameraKey, setCameraKey] = useState(0);
  const lockedRef = useRef(false);

  if (!activeHouseholdId) {
    return <Redirect href="/households" />;
  }

  const openItem = (params: Record<string, string>) => {
    router.replace({ pathname: '/item/new', params });
  };

  const handleBarcodeScanned = async (result: { data: string }) => {
    if (lockedRef.current || phase !== 'scanning') {
      return;
    }
    lockedRef.current = true;
    const products = getInventoryStore().listProducts(activeHouseholdId);
    const resolution = resolveScannedBarcode(result.data, products);
    if (resolution.kind === 'invalid') {
      setPhase('invalid');
      return;
    }
    if (resolution.kind === 'local') {
      setLoaderKey('scanner.loadingLocal');
      setPhase('looking_up');
      openItem({ productId: resolution.product.id });
      return;
    }
    setLoaderKey('scanner.loadingRemote');
    setPhase('looking_up');
    const outcome = await lookupRemoteBarcode(resolution.barcode, {
      online: isOnline,
      lookupRemote: (code) => getBarcodeApi().lookup(code),
    });
    if (outcome.kind === 'found') {
      openItem(itemParamsForProduct(outcome.product));
    } else {
      openItem(itemParamsForManual(outcome.barcode, outcome.reason));
    }
  };

  const rescan = () => {
    lockedRef.current = false;
    setPhase('scanning');
  };

  const retryCamera = () => {
    lockedRef.current = false;
    setPhase('scanning');
    setCameraKey((value) => value + 1);
  };

  const renderPermissionState = () => {
    if (!permission) {
      return (
        <AppCard testID="scanner-permission-loading">
          <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
            {t('common.loading')}
          </AppText>
        </AppCard>
      );
    }
    if (permission.granted) {
      return null;
    }
    const canAskAgain = permission.canAskAgain !== false;
    return (
      <AppCard testID={canAskAgain ? 'scanner-permission' : 'scanner-permission-denied'}>
        <AppText variant="sectionTitle">
          {t(canAskAgain ? 'scanner.permissionTitle' : 'scanner.permissionDeniedTitle')}
        </AppText>
        <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
          {t(canAskAgain ? 'scanner.permissionBody' : 'scanner.permissionDeniedBody')}
        </AppText>
        {canAskAgain ? (
          <PillButton
            testID="scanner-grant-permission"
            variant="primary"
            onPress={() => void requestPermission()}
          >
            {t('scanner.grantPermission')}
          </PillButton>
        ) : (
          <PillButton
            testID="scanner-open-settings"
            variant="primary"
            onPress={() => void Linking.openSettings()}
          >
            {t('scanner.openSettings')}
          </PillButton>
        )}
      </AppCard>
    );
  };

  const canRenderCamera = permission?.granted === true && phase === 'scanning';

  return (
    <AppScreen
      header={
        <HeroHeader
          title={t('scanner.title')}
          subtitle={t('scanner.subtitle')}
          actions={
            <IconButton
              testID="scanner-back"
              icon="arrow-left"
              iconColor={theme.tokens.onPrimary}
              accessibilityLabel={t('scanner.back')}
              onPress={() => router.back()}
            />
          }
        >
          {!isOnline ? (
            <NoticeBanner
              tone="info"
              message={t('scanner.offlineNotice')}
              testID="scanner-offline-notice"
            />
          ) : null}
        </HeroHeader>
      }
    >
      {renderPermissionState()}

      {permission?.granted && phase !== 'camera_error' ? (
        <>
          {canRenderCamera ? (
            <View style={styles.cameraBox}>
              <CameraView
                key={cameraKey}
                testID="scanner-camera"
                style={StyleSheet.absoluteFill}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: [...SCANNER_BARCODE_TYPES] }}
                onBarcodeScanned={handleBarcodeScanned}
                onMountError={() => setPhase('camera_error')}
              />
            </View>
          ) : null}
          {phase === 'looking_up' ? (
            <AppCard testID="scanner-loading">
              <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
                {t(loaderKey)}
              </AppText>
            </AppCard>
          ) : null}
          {phase === 'invalid' ? (
            <AppCard testID="scanner-error">
              <AppText variant="body" accessibilityRole="alert" accessibilityLiveRegion="polite">
                {t('scanner.invalidBarcode')}
              </AppText>
              <PillButton testID="scanner-rescan" variant="primary" onPress={rescan}>
                {t('scanner.rescan')}
              </PillButton>
            </AppCard>
          ) : null}
        </>
      ) : null}

      {permission?.granted && phase === 'camera_error' ? (
        <AppCard testID="scanner-camera-error">
          <AppText variant="body" accessibilityRole="alert" accessibilityLiveRegion="polite">
            {t('scanner.cameraError')}
          </AppText>
          <PillButton testID="scanner-retry-camera" variant="primary" onPress={retryCamera}>
            {t('common.retry')}
          </PillButton>
        </AppCard>
      ) : null}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  cameraBox: {
    height: 420,
    borderRadius: spacing.md,
    overflow: 'hidden',
    backgroundColor: '#000000',
  },
});
