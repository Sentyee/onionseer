import { addNetworkStateListener } from 'expo-network';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { useSessionStore } from '@/src/features/auth/data/sessionStore';
import { getNutritionTargetsService } from '@/src/services';

/**
 * Dispara el refresco de la configuración nutricional global al iniciar
 * sesión/entrar en un hogar, al volver a primer plano y al recuperar la red.
 * Los errores no bloquean la app y la última caché válida sigue disponible.
 */
export function useNutritionTargetsSyncTriggers(): void {
  const status = useSessionStore((state) => state.status);
  const activeHouseholdId = useSessionStore((state) => state.activeHouseholdId);

  useEffect(() => {
    if (status !== 'authenticated') {
      return undefined;
    }
    const sync = () => {
      void getNutritionTargetsService()
        .sync()
        .catch(() => {
          // La siguiente entrada/red reintenta; la caché previa sigue disponible.
        });
    };

    sync();

    const appStateSubscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        sync();
      }
    });
    const networkSubscription = addNetworkStateListener((state) => {
      if (state.isConnected !== false && state.isInternetReachable !== false) {
        sync();
      }
    });

    return () => {
      appStateSubscription.remove();
      networkSubscription.remove();
    };
  }, [status, activeHouseholdId]);
}
