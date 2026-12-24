import { QueryClient, QueryClientProvider, focusManager } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AppState, useColorScheme } from 'react-native';
import { PaperProvider } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { initializeI18n } from '@/src/core/i18n';
import { AppCard } from '@/src/core/ui/AppCard';
import { AppScreen } from '@/src/core/ui/AppScreen';
import { AppText } from '@/src/core/ui/AppText';
import { useAppFonts } from '@/src/core/ui/fonts';
import { HeroHeader } from '@/src/core/ui/HeroHeader';
import { PillButton } from '@/src/core/ui/PillButton';
import { getPaperTheme, useAppTheme } from '@/src/core/ui/theme';
import { useSessionStore } from '@/src/features/auth/data/sessionStore';
import { configureForegroundNotificationHandler } from '@/src/features/notifications/data/pushDeviceClient';

initializeI18n();
void SplashScreen.preventAutoHideAsync().catch(() => {});

export { ErrorBoundary } from 'expo-router';

function DatabaseErrorScreen({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  const theme = useAppTheme();
  return (
    <AppScreen header={<HeroHeader title={t('common.appName')} />}>
      <AppCard>
        <AppText variant="sectionTitle">{t('session.dbErrorTitle')}</AppText>
        <AppText variant="body" color={theme.tokens.textMuted}>
          {t('session.dbErrorBody')}
        </AppText>
        <PillButton testID="db-error-retry" variant="primary" onPress={onRetry}>
          {t('common.retry')}
        </PillButton>
      </AppCard>
    </AppScreen>
  );
}

function RootNavigator({ status }: { status: 'anonymous' | 'authenticated' }) {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={status === 'anonymous'}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={status === 'authenticated'}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const status = useSessionStore((state) => state.status);
  const dbError = useSessionStore((state) => state.dbError);
  const bootstrap = useSessionStore((state) => state.bootstrap);
  const colorScheme = useColorScheme();
  const theme = getPaperTheme(colorScheme);
  const fonts = useAppFonts();
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: 1, staleTime: 30_000 },
          mutations: { retry: 0 },
        },
      }),
  );

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    configureForegroundNotificationHandler();
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      focusManager.setFocused(state === 'active');
    });
    return () => subscription.remove();
  }, []);

  const ready = status !== 'loading' && (fonts.loaded || fonts.error !== null);
  useEffect(() => {
    if (ready) {
      void SplashScreen.hideAsync().catch(() => {});
    }
  }, [ready]);

  if (!ready) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <PaperProvider theme={theme}>
        <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />
        <QueryClientProvider client={queryClient}>
          {dbError ? (
            <DatabaseErrorScreen onRetry={() => void bootstrap()} />
          ) : (
            <RootNavigator status={status === 'authenticated' ? 'authenticated' : 'anonymous'} />
          )}
        </QueryClientProvider>
      </PaperProvider>
    </SafeAreaProvider>
  );
}
