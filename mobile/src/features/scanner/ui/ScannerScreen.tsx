import { CameraView, useCameraPermissions } from 'expo-camera';
import { Redirect, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { Button, Surface, Text, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';

import { useIsOnline } from '@/src/core/network/useIsOnline';
import { ScreenContainer } from '@/src/core/ui/ScreenContainer';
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
  const theme = useTheme();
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
        <Surface elevation={1} style={styles.panel} testID="scanner-permission-loading">
          <Text variant="bodyMedium">{t('common.loading')}</Text>
        </Surface>
      );
    }
    if (permission.granted) {
      return null;
    }
    const canAskAgain = permission.canAskAgain !== false;
    return (
      <Surface
        elevation={1}
        style={styles.panel}
        testID={canAskAgain ? 'scanner-permission' : 'scanner-permission-denied'}
      >
        <Text variant="titleMedium">
          {t(canAskAgain ? 'scanner.permissionTitle' : 'scanner.permissionDeniedTitle')}
        </Text>
        <Text variant="bodyMedium" style={styles.muted}>
          {t(canAskAgain ? 'scanner.permissionBody' : 'scanner.permissionDeniedBody')}
        </Text>
        {canAskAgain ? (
          <Button
            testID="scanner-grant-permission"
            mode="contained"
            onPress={() => void requestPermission()}
          >
            {t('scanner.grantPermission')}
          </Button>
        ) : (
          <Button
            testID="scanner-open-settings"
            mode="contained"
            onPress={() => void Linking.openSettings()}
          >
            {t('scanner.openSettings')}
          </Button>
        )}
      </Surface>
    );
  };

  const canRenderCamera = permission?.granted === true && phase === 'scanning';

  return (
    <ScreenContainer>
      <View style={styles.header}>
        <Button testID="scanner-back" mode="text" onPress={() => router.back()}>
          {t('scanner.back')}
        </Button>
        <Text variant="headlineSmall">{t('scanner.title')}</Text>
        <Text variant="bodyMedium" style={styles.muted}>
          {t('scanner.subtitle')}
        </Text>
        {!isOnline ? (
          <Surface
            elevation={0}
            style={[styles.notice, { backgroundColor: theme.colors.secondaryContainer }]}
          >
            <Text variant="bodySmall" testID="scanner-offline-notice">
              {t('scanner.offlineNotice')}
            </Text>
          </Surface>
        ) : null}
      </View>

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
            <Surface elevation={1} style={styles.panel} testID="scanner-loading">
              <Text variant="bodyMedium">{t(loaderKey)}</Text>
            </Surface>
          ) : null}
          {phase === 'invalid' ? (
            <Surface elevation={1} style={styles.panel} testID="scanner-error">
              <Text variant="bodyMedium">{t('scanner.invalidBarcode')}</Text>
              <Button testID="scanner-rescan" mode="contained" onPress={rescan}>
                {t('scanner.rescan')}
              </Button>
            </Surface>
          ) : null}
        </>
      ) : null}

      {permission?.granted && phase === 'camera_error' ? (
        <Surface elevation={1} style={styles.panel} testID="scanner-camera-error">
          <Text variant="bodyMedium">{t('scanner.cameraError')}</Text>
          <Button testID="scanner-retry-camera" mode="contained" onPress={retryCamera}>
            {t('common.retry')}
          </Button>
        </Surface>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: { gap: 4 },
  muted: { opacity: 0.75 },
  notice: { padding: 10, borderRadius: 12 },
  panel: { padding: 16, borderRadius: 16, gap: 10, alignItems: 'center' },
  cameraBox: {
    height: 420,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#000',
  },
});
