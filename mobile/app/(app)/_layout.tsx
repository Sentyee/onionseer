import { Stack } from 'expo-router';

import { useCatalogSyncTriggers } from '@/src/features/catalog/ui/useCatalogSyncTriggers';
import { useSyncTriggers } from '@/src/features/inventory/ui/useSyncTriggers';

export default function AppLayout() {
  useSyncTriggers();
  useCatalogSyncTriggers();
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="households" />
      <Stack.Screen name="item/new" />
      <Stack.Screen name="item/[id]" />
      <Stack.Screen name="products" />
    </Stack>
  );
}
