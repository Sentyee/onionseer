import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { IconButton } from 'react-native-paper';
import { useTranslation } from 'react-i18next';

import { AppCard } from '@/src/core/ui/AppCard';
import { AppScreen } from '@/src/core/ui/AppScreen';
import { AppText } from '@/src/core/ui/AppText';
import { HeroHeader } from '@/src/core/ui/HeroHeader';
import { PillButton } from '@/src/core/ui/PillButton';
import { useAppTheme } from '@/src/core/ui/theme';
import { spacing } from '@/src/core/ui/tokens';
import {
  MAX_OCR_TEXT_LENGTH,
  classifyOcrError,
  validateOcrText,
  type OcrErrorReason,
  type OcrTextSummary,
} from '@/src/features/receipts/domain/ocr';
import {
  deleteTemporaryImage,
  getAvailableOcrLanguages,
  recognizeReceiptText,
} from '@/src/features/receipts/data/receiptOcr';

type TestStatus = 'idle' | 'recognizing' | 'done' | 'empty' | 'too_long' | 'error' | 'permission';

export default function ReceiptOcrTestScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const theme = useAppTheme();
  const [status, setStatus] = useState<TestStatus>('idle');
  const [text, setText] = useState('');
  const [summary, setSummary] = useState<OcrTextSummary | null>(null);
  const [durationMs, setDurationMs] = useState<number | null>(null);
  const [errorReason, setErrorReason] = useState<OcrErrorReason>('unknown');
  const [languages, setLanguages] = useState<string[] | null>(null);
  const [languagesError, setLanguagesError] = useState(false);

  useEffect(() => {
    let active = true;
    getAvailableOcrLanguages()
      .then((available) => {
        if (active) {
          setLanguages(available);
        }
      })
      .catch(() => {
        if (active) {
          setLanguagesError(true);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const pickTicket = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setStatus('permission');
      return;
    }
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
    setText('');
    setSummary(null);
    setDurationMs(null);
    const startedAt = Date.now();
    try {
      const recognized = await recognizeReceiptText(asset.uri);
      const validation = validateOcrText(recognized);
      setDurationMs(Date.now() - startedAt);
      if (validation.kind === 'empty') {
        setStatus('empty');
        return;
      }
      if (validation.kind === 'too_long') {
        setText(validation.text);
        setStatus('too_long');
        return;
      }
      setText(validation.text);
      setSummary(validation.summary);
      setStatus('done');
    } catch (error) {
      setDurationMs(Date.now() - startedAt);
      setErrorReason(classifyOcrError(error));
      setStatus('error');
    } finally {
      deleteTemporaryImage(asset.uri);
    }
  };

  const canPick = status !== 'recognizing';
  const errorMessageKey =
    errorReason === 'model_unavailable'
      ? 'receipts.ocrTest.errorModel'
      : errorReason === 'invalid_image'
        ? 'receipts.ocrTest.errorImage'
        : 'receipts.ocrTest.errorGeneric';

  return (
    <AppScreen
      testID="receipt-ocr-test"
      header={
        <HeroHeader
          title={t('receipts.ocrTest.title')}
          subtitle={t('receipts.ocrTest.subtitle')}
          actions={
            <IconButton
              testID="receipt-ocr-back"
              icon="arrow-left"
              iconColor={theme.tokens.onPrimary}
              accessibilityLabel={t('receipts.ocrTest.back')}
              onPress={() => router.back()}
            />
          }
        >
          {languages ? (
            <AppText
              variant="bodySecondary"
              color={theme.tokens.headerSubtitle}
              testID="receipt-ocr-languages"
            >
              {t('receipts.ocrTest.languages', { languages: languages.join(', ') })}
            </AppText>
          ) : null}
          {languagesError ? (
            <AppText
              variant="bodySecondary"
              color={theme.tokens.headerSubtitle}
              testID="receipt-ocr-languages-error"
            >
              {t('receipts.ocrTest.languagesError')}
            </AppText>
          ) : null}
        </HeroHeader>
      }
    >
      <AppCard>
        <AppText variant="body">{t('receipts.ocrTest.intro')}</AppText>
        <PillButton
          testID="receipt-ocr-pick"
          variant="primary"
          onPress={() => void pickTicket()}
          disabled={!canPick}
          loading={status === 'recognizing'}
        >
          {t('receipts.ocrTest.pickButton')}
        </PillButton>
      </AppCard>

      {status === 'recognizing' ? (
        <AppCard testID="receipt-ocr-loading">
          <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
            {t('receipts.ocrTest.recognizing')}
          </AppText>
        </AppCard>
      ) : null}

      {status === 'permission' ? (
        <AppCard testID="receipt-ocr-permission">
          <AppText variant="sectionTitle">{t('receipts.ocrTest.permissionTitle')}</AppText>
          <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
            {t('receipts.ocrTest.permissionBody')}
          </AppText>
        </AppCard>
      ) : null}

      {status === 'empty' ? (
        <AppCard testID="receipt-ocr-empty">
          <AppText variant="sectionTitle">{t('receipts.ocrTest.emptyTitle')}</AppText>
          <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
            {t('receipts.ocrTest.emptyBody')}
          </AppText>
        </AppCard>
      ) : null}

      {status === 'too_long' ? (
        <AppCard testID="receipt-ocr-too-long">
          <AppText variant="sectionTitle">{t('receipts.ocrTest.tooLongTitle')}</AppText>
          <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
            {t('receipts.ocrTest.tooLongBody', { max: MAX_OCR_TEXT_LENGTH })}
          </AppText>
        </AppCard>
      ) : null}

      {status === 'error' ? (
        <AppCard testID="receipt-ocr-error">
          <AppText variant="sectionTitle">{t('receipts.ocrTest.errorTitle')}</AppText>
          <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
            {t(errorMessageKey)}
          </AppText>
        </AppCard>
      ) : null}

      {status === 'done' && summary ? (
        <AppCard testID="receipt-ocr-result">
          <AppText variant="sectionTitle">{t('receipts.ocrTest.resultTitle')}</AppText>
          <View style={styles.stats}>
            <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
              {t('receipts.ocrTest.chars', { count: summary.characterCount })}
            </AppText>
            <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
              {t('receipts.ocrTest.lines', { count: summary.nonEmptyLineCount })}
            </AppText>
            {durationMs !== null ? (
              <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
                {t('receipts.ocrTest.duration', { ms: durationMs })}
              </AppText>
            ) : null}
          </View>
          <AppText testID="receipt-ocr-text" style={styles.mono}>
            {text}
          </AppText>
          <AppText variant="bodySecondary" color={theme.tokens.textMuted}>
            {t('receipts.ocrTest.imageDeleted')}
          </AppText>
          <PillButton
            testID="receipt-ocr-try-another"
            variant="tonal"
            onPress={() => void pickTicket()}
          >
            {t('receipts.ocrTest.tryAnother')}
          </PillButton>
        </AppCard>
      ) : null}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  stats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  mono: {
    fontFamily: 'monospace',
  },
});
