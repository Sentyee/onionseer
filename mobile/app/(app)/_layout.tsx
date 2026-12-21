import { Stack } from 'expo-router';

export default function AppLayout() {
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
