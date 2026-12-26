import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { Redirect, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { AppIconButton as IconButton } from '@/src/core/ui/AppIconButton';
import { useTranslation } from 'react-i18next';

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
  MAX_OCR_TEXT_LENGTH,
  classifyOcrError,
  validateOcrText,
  type OcrErrorReason,
} from '@/src/features/receipts/domain/ocr';
import {
  deleteTemporaryImage,
  recognizeReceiptText,
} from '@/src/features/receipts/data/receiptOcr';
import { getReceiptService } from '@/src/services';

type ScanStatus = 'idle' | 'recognizing' | 'empty' | 'too_long' | 'error';

interface PermissionNotice {
  kind: 'camera' | 'gallery';
  canAskAgain: boolean;
}

export default function ReceiptScanScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const theme = useAppTheme();
  const activeHouseholdId = useSessionStore((state) => state.activeHouseholdId);
  const service = getReceiptService();

  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const lockedRef = useRef(false);

  const [status, setStatus] = useState<ScanStatus>('idle');
  const [ocrError, setOcrError] = useState<OcrErrorReason>('unknown');
  const [errorMessageKey, setErrorMessageKey] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [permissionNotice, setPermissionNotice] = useState<PermissionNotice | null>(null);

  if (!activeHouseholdId) {
    return <Redirect href="/households" />;
  }

  const runOcrAndSave = async (imageUri: string) => {
    try {
      const text = await recognizeReceiptText(imageUri);
      const validation = validateOcrText(text);
      if (validation.kind === 'empty') {
        setStatus('empty');
        return;
      }
      if (validation.kind === 'too_long') {
        setStatus('too_long');
        return;
      }
      let receiptId: string;
      try {
        const receipt = service.createLocalDraft(activeHouseholdId, validation.text);
        receiptId = receipt.id;
      } catch {
        setErrorMessageKey('receipts.scan.errorSave');
        setStatus('error');
        return;
      }
      try {
        await service.processDraft(activeHouseholdId, receiptId);
      } catch {
        // El borrador ya está en SQLite; la revisión permite reintentar.
      }
      router.replace(`/receipts/${receiptId}`);
    } catch (error) {
      setOcrError(classifyOcrError(error));
      setErrorMessageKey(null);
      setStatus('error');
    } finally {
      deleteTemporaryImage(imageUri);
    }
  };

  const onPickFromGallery = async () => {
    lockedRef.current = true;
    setStatus('idle');
    setErrorMessageKey(null);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setPermissionNotice({ kind: 'gallery', canAskAgain: permission.canAskAgain !== false });
        return;
      }
      setPermissionNotice(null);
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 1,
      });
      const asset = result.canceled ? null : result.assets[0];
      if (!asset) {
        return;
      }
      setStatus('recognizing');
      await runOcrAndSave(asset.uri);
    } catch {
      setErrorMessageKey('receipts.scan.errorGallery');
      setStatus('error');
    } finally {
      lockedRef.current = false;
    }
  };

  const onOpenCamera = async () => {
    setStatus('idle');
    setErrorMessageKey(null);
    if (cameraPermission?.granted) {
      setPermissionNotice(null);
      setCameraOpen(true);
      return;
    }
    if (cameraPermission?.canAskAgain === false) {
      setPermissionNotice({ kind: 'camera', canAskAgain: false });
      return;
    }
    const permission = await requestCameraPermission();
    if (permission.granted) {
      setPermissionNotice(null);
      setCameraOpen(true);
    } else {
      setPermissionNotice({ kind: 'camera', canAskAgain: permission.canAskAgain !== false });
    }
  };

  const onCapture = async () => {
    if (lockedRef.current || !cameraRef.current) {
      return;
    }
    lockedRef.current = true;
    setCameraOpen(false);
    setStatus('recognizing');
    let imageUri: string | null = null;
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 1 });
      imageUri = photo.uri;
    } catch {
      setErrorMessageKey('receipts.scan.cameraError');
      setStatus('error');
      lockedRef.current = false;
      return;
    }
    try {
      await runOcrAndSave(imageUri);
    } finally {
      lockedRef.current = false;
    }
  };

  const permissionCard = (() => {
    if (!permissionNotice) {
      return null;
    }
    const { kind, canAskAgain } = permissionNotice;
    const title =
      kind === 'camera'
        ? t(canAskAgain ? 'receipts.scan.cameraPermissionTitle' : 'receipts.scan.cameraDeniedTitle')
        : t(
            canAskAgain
              ? 'receipts.scan.galleryPermissionTitle'
              : 'receipts.scan.galleryDeniedTitle',
          );
    const body =
      kind === 'camera'
        ? t(canAskAgain ? 'receipts.scan.cameraPermissionBody' : 'receipts.scan.cameraDeniedBody')
        : t(
            canAskAgain ? 'receipts.scan.galleryPermissionBody' : 'receipts.scan.galleryDeniedBody',
          );
    const testID =
      kind === 'camera'
        ? canAskAgain
          ? 'receipt-scan-camera-permission'
          : 'receipt-scan-camera-denied'
        : canAskAgain
          ? 'receipt-scan-gallery-permission'
          : 'receipt-scan-gallery-denied';
    return (
      <AppCard testID={testID}>
        <AppText variant="sectionTitle">{title}</AppText>
        <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
          {body}
        </AppText>
        {canAskAgain ? (
          <PillButton
            testID={kind === 'camera' ? 'receipt-scan-camera-grant' : 'receipt-scan-gallery-grant'}
            variant="primary"
            onPress={() => void (kind === 'camera' ? onOpenCamera() : onPickFromGallery())}
          >
            {kind === 'camera' ? t('receipts.scan.allowCamera') : t('receipts.scan.allowGallery')}
          </PillButton>
        ) : (
          <PillButton
            testID={
              kind === 'camera'
                ? 'receipt-scan-camera-open-settings'
                : 'receipt-scan-gallery-open-settings'
            }
            variant="primary"
            onPress={() => void Linking.openSettings()}
          >
            {t('receipts.scan.openSettings')}
          </PillButton>
        )}
      </AppCard>
    );
  })();

  const errorMessage = (() => {
    if (errorMessageKey) {
      return t(errorMessageKey);
    }
    if (ocrError === 'model_unavailable') {
      return t('receipts.scan.errorModel');
    }
    if (ocrError === 'invalid_image') {
      return t('receipts.scan.errorImage');
    }
    if (ocrError === 'ocr_failed') {
      return t('receipts.scan.errorOcr');
    }
    return t('receipts.scan.errorGeneric');
  })();

  const busy = status === 'recognizing';

  return (
    <AppScreen
      testID="receipt-scan"
      header={
        <HeroHeader
          title={t('receipts.scan.title')}
          actions={
            <IconButton
              testID="receipt-scan-back"
              icon="arrow-left"
              iconColor={theme.tokens.onPrimary}
              accessibilityLabel={t('receipts.back')}
              onPress={() => router.back()}
            />
          }
        />
      }
    >
      <NoticeBanner
        tone="info"
        testID="receipt-scan-privacy"
        message={t('receipts.scan.privacy')}
      />

      {permissionCard}

      {cameraOpen && cameraPermission?.granted ? (
        <AppCard testID="receipt-scan-camera-card">
          <View style={styles.cameraBox}>
            <CameraView
              ref={cameraRef}
              testID="receipt-scan-camera"
              style={StyleSheet.absoluteFill}
              facing="back"
              onMountError={() => {
                setCameraOpen(false);
                setErrorMessageKey('receipts.scan.cameraError');
                setStatus('error');
              }}
            />
          </View>
          <PillButton
            testID="receipt-scan-capture"
            variant="accent"
            onPress={() => void onCapture()}
            disabled={busy}
          >
            {t('receipts.scan.captureButton')}
          </PillButton>
          <PillButton
            testID="receipt-scan-camera-cancel"
            variant="text"
            onPress={() => setCameraOpen(false)}
            disabled={busy}
          >
            {t('common.cancel')}
          </PillButton>
        </AppCard>
      ) : (
        <AppCard>
          <AppText variant="body">{t('receipts.scan.intro')}</AppText>
          <PillButton
            testID="receipt-scan-take-photo"
            variant="primary"
            icon="camera-outline"
            onPress={() => void onOpenCamera()}
            disabled={busy}
          >
            {t('receipts.scan.takePhoto')}
          </PillButton>
          <PillButton
            testID="receipt-scan-pick-gallery"
            variant="tonal"
            icon="image-outline"
            onPress={() => void onPickFromGallery()}
            disabled={busy}
          >
            {t('receipts.scan.pickGallery')}
          </PillButton>
        </AppCard>
      )}

      {status === 'recognizing' ? (
        <AppCard testID="receipt-scan-loading">
          <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
            {t('receipts.scan.recognizing')}
          </AppText>
        </AppCard>
      ) : null}

      {status === 'empty' ? (
        <AppCard testID="receipt-scan-empty">
          <AppText variant="sectionTitle">{t('receipts.scan.emptyTitle')}</AppText>
          <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
            {t('receipts.scan.emptyBody')}
          </AppText>
        </AppCard>
      ) : null}

      {status === 'too_long' ? (
        <AppCard testID="receipt-scan-too-long">
          <AppText variant="sectionTitle">{t('receipts.scan.tooLongTitle')}</AppText>
          <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
            {t('receipts.scan.tooLongBody', { max: MAX_OCR_TEXT_LENGTH })}
          </AppText>
        </AppCard>
      ) : null}

      {status === 'error' ? (
        <AppCard testID="receipt-scan-error">
          <AppText variant="sectionTitle">{t('receipts.scan.errorTitle')}</AppText>
          <AppText
            variant="bodySecondary"
            color={theme.tokens.dangerText}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
          >
            {errorMessage}
          </AppText>
        </AppCard>
      ) : null}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  cameraBox: {
    height: 360,
    borderRadius: spacing.md,
    overflow: 'hidden',
    backgroundColor: '#000000',
  },
});
