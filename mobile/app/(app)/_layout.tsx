import { Stack } from 'expo-router';

import { useCatalogSyncTriggers } from '@/src/features/catalog/ui/useCatalogSyncTriggers';
import { useNutritionTargetsSyncTriggers } from '@/src/features/nutrition/ui/useNutritionTargetsSyncTriggers';
import { useReceiptSyncTriggers } from '@/src/features/receipts/ui/useReceiptSyncTriggers';
import { useSyncTriggers } from '@/src/features/inventory/ui/useSyncTriggers';
import { usePushNotifications } from '@/src/features/notifications/ui/usePushNotifications';

export default function AppLayout() {
  useSyncTriggers();
  useCatalogSyncTriggers();
  useNutritionTargetsSyncTriggers();
  useReceiptSyncTriggers();
  usePushNotifications();
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="households" />
      <Stack.Screen name="item/new" />
      <Stack.Screen name="item/[id]" />
      <Stack.Screen name="scan" />
      <Stack.Screen name="receipts-ocr-test" />
      <Stack.Screen name="receipts/index" />
      <Stack.Screen name="receipts/scan" />
      <Stack.Screen name="receipts/[id]" />
      <Stack.Screen name="prices/index" />
      <Stack.Screen name="prices/[productId]" />
      <Stack.Screen name="stats" />
      <Stack.Screen name="products" />
      <Stack.Screen name="shopping" />
      <Stack.Screen name="nutrition" />
      <Stack.Screen name="settings" />
      <Stack.Screen name="licenses" />
      <Stack.Screen name="notifications" />
    </Stack>
  );
}
