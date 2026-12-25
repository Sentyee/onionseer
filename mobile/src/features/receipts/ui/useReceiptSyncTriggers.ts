import { addNetworkStateListener } from 'expo-network';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { useSessionStore } from '@/src/features/auth/data/sessionStore';
import { getReceiptService } from '@/src/services';

/**
 * Reintenta el análisis de tickets PENDING_PARSE y los borradores sucios al
 * iniciar sesión/entrar en un hogar, volver a primer plano o recuperar red.
 * Los errores no bloquean la app; el borrador local sigue disponible.
 */
export function useReceiptSyncTriggers(): void {
  const status = useSessionStore((state) => state.status);
  const activeHouseholdId = useSessionStore((state) => state.activeHouseholdId);

  useEffect(() => {
    if (status !== 'authenticated' || !activeHouseholdId) {
      return undefined;
    }
    const sync = () => {
      void getReceiptService()
        .syncPending(activeHouseholdId)
        .catch(() => {
          // El siguiente disparo reintenta; los borradores siguen en SQLite.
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
