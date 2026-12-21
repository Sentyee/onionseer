import { addNetworkStateListener } from 'expo-network';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { useSessionStore } from '@/src/features/auth/data/sessionStore';
import { getSyncScheduler } from '@/src/services';

/**
 * Suscribe los disparadores globales del motor mientras hay un hogar activo:
 * entrada/cambio de hogar, vuelta a primer plano y recuperación de red.
 * El efecto se limpia al desmontar o cambiar de hogar para no duplicar listeners.
 */
export function useSyncTriggers(): void {
  const status = useSessionStore((state) => state.status);
  const activeHouseholdId = useSessionStore((state) => state.activeHouseholdId);

  useEffect(() => {
    if (status !== 'authenticated' || !activeHouseholdId) {
      return undefined;
    }
    const scheduler = getSyncScheduler();
    const trigger = () => {
      void scheduler.triggerNow(activeHouseholdId);
    };

    trigger();

    const appStateSubscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        trigger();
      }
    });
    const networkSubscription = addNetworkStateListener((state) => {
      if (state.isConnected !== false && state.isInternetReachable !== false) {
        trigger();
      }
    });

    return () => {
      appStateSubscription.remove();
      networkSubscription.remove();
    };
  }, [status, activeHouseholdId]);
}
