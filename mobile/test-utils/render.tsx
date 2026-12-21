import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { PaperProvider } from 'react-native-paper';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { initializeI18n } from '@/src/core/i18n';
import { lightTheme } from '@/src/core/ui/theme';

const INITIAL_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

/** Envuelve una pantalla con los mismos providers que el layout raíz. */
export async function renderWithProviders(ui: ReactElement) {
  initializeI18n('es');
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false, gcTime: 0 },
    },
  });
  return await render(
    <SafeAreaProvider initialMetrics={INITIAL_METRICS}>
      <PaperProvider theme={lightTheme}>
        <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
      </PaperProvider>
    </SafeAreaProvider>,
  );
}
