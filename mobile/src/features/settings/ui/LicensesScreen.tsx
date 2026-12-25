import { useRouter } from 'expo-router';
import { StyleSheet } from 'react-native';
import { IconButton } from 'react-native-paper';
import { useTranslation } from 'react-i18next';

import { AppCard } from '@/src/core/ui/AppCard';
import { AppScreen } from '@/src/core/ui/AppScreen';
import { AppText } from '@/src/core/ui/AppText';
import { HeroHeader } from '@/src/core/ui/HeroHeader';
import { useAppTheme } from '@/src/core/ui/theme';
import { spacing } from '@/src/core/ui/tokens';

export default function LicensesScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const theme = useAppTheme();

  return (
    <AppScreen
      testID="licenses-scroll"
      header={
        <HeroHeader
          title={t('licenses.title')}
          subtitle={t('licenses.subtitle')}
          actions={
            <IconButton
              testID="licenses-back"
              icon="arrow-left"
              iconColor={theme.tokens.onPrimary}
              accessibilityLabel={t('licenses.back')}
              onPress={() => router.back()}
            />
          }
        />
      }
    >
      <AppCard testID="licenses-figtree" style={styles.card}>
        <AppText variant="sectionTitle">{t('licenses.figtreeTitle')}</AppText>
        <AppText variant="body">{t('licenses.figtreeBody')}</AppText>
      </AppCard>
      <AppCard testID="licenses-open-food-facts" style={styles.card}>
        <AppText variant="sectionTitle">{t('licenses.openFoodFactsTitle')}</AppText>
        <AppText variant="body">{t('licenses.openFoodFactsBody')}</AppText>
      </AppCard>
      <AppCard testID="licenses-rn-mlkit-ocr" style={styles.card}>
        <AppText variant="sectionTitle">{t('licenses.mlkitTitle')}</AppText>
        <AppText variant="body">{t('licenses.mlkitBody')}</AppText>
      </AppCard>
      <AppCard testID="licenses-onionseer" style={styles.card}>
        <AppText variant="sectionTitle">{t('licenses.appTitle')}</AppText>
        <AppText variant="body">{t('licenses.appBody')}</AppText>
      </AppCard>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.xs },
});
