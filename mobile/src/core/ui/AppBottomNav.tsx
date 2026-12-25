import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { BottomNav, type BottomNavItem } from '@/src/core/ui/BottomNav';

export type AppTab = 'inventory' | 'shopping' | 'nutrition' | 'settings';

/** Barra inferior común: Inventario · Compra · Dieta · Ajustes. */
export function AppBottomNav({ active }: { active: AppTab }) {
  const router = useRouter();
  const { t } = useTranslation();

  const items: BottomNavItem[] = [
    {
      key: 'inventory',
      label: t('nav.inventory'),
      active: active === 'inventory',
      onPress: () => router.push('/'),
      testID: 'nav-inventory',
    },
    {
      key: 'shopping',
      label: t('nav.shopping'),
      active: active === 'shopping',
      onPress: () => router.push('/shopping'),
      testID: 'nav-shopping',
    },
    {
      key: 'nutrition',
      label: t('nav.nutrition'),
      active: active === 'nutrition',
      onPress: () => router.push('/nutrition'),
      testID: 'nav-nutrition',
    },
    {
      key: 'settings',
      label: t('nav.settings'),
      active: active === 'settings',
      onPress: () => router.push('/settings'),
      testID: 'nav-settings',
    },
  ];

  return <BottomNav testID="app-bottom-nav" items={items} />;
}
