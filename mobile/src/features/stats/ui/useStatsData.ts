import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';

import { apiErrorKey } from '@/src/core/network/apiError';
import { useIsOnline } from '@/src/core/network/useIsOnline';
import { useSessionStore } from '@/src/features/auth/data/sessionStore';
import type { Household } from '@/src/features/household/domain/household';
import { listCachedHouseholds } from '@/src/features/household/data/householdRepository';
import { subscribeLocalDataChanges } from '@/src/features/inventory/data/localChangeNotifier';
import { getAppDatabase, getReceiptService, getStatsLocalRepository } from '@/src/services';
import type { StatsLocalSnapshot } from '../domain/types';

export interface StatsDataState {
  activeHouseholdId: string | null;
  household: Household | null;
  snapshot: StatsLocalSnapshot | null;
  snapshotError: boolean;
  loading: boolean;
  refreshing: boolean;
  pageError: string | null;
  isOnline: boolean;
  reload: () => void;
  refreshFromNetwork: (initial?: boolean) => Promise<void>;
}

/**
 * Carga local de estadísticas de desperdicio (solo SQLite) con refresco de la
 * caché de tickets confirmados cuando hay red. La pantalla nunca pinta con
 * datos de red directos: el refresco actualiza SQLite y después se relee la
 * instantánea. Las escrituras locales de inventario/tickets notifican y
 * recalculan sin red.
 */
export function useStatsData(): StatsDataState {
  const isOnline = useIsOnline();
  const activeHouseholdId = useSessionStore((state) => state.activeHouseholdId);
  const repository = getStatsLocalRepository();
  const receiptService = getReceiptService();

  const [refreshToken, setRefreshToken] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);

  const reload = useCallback(() => {
    setRefreshToken((value) => value + 1);
  }, []);

  useFocusEffect(reload);

  useEffect(
    () =>
      subscribeLocalDataChanges((changedHouseholdId) => {
        if (changedHouseholdId === activeHouseholdId) {
          reload();
        }
      }),
    [activeHouseholdId, reload],
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        reload();
      }
    });
    return () => subscription.remove();
  }, [reload]);

  const household = useMemo(() => {
    if (!activeHouseholdId) {
      return null;
    }
    void refreshToken;
    try {
      return (
        listCachedHouseholds(getAppDatabase()).find((item) => item.id === activeHouseholdId) ?? null
      );
    } catch {
      return null;
    }
  }, [activeHouseholdId, refreshToken]);

  const snapshotState = useMemo(() => {
    if (!activeHouseholdId) {
      return { snapshot: null, error: false };
    }
    void refreshToken;
    try {
      return {
        snapshot: repository.loadSnapshot(activeHouseholdId),
        error: false,
      };
    } catch {
      return { snapshot: null, error: true };
    }
  }, [activeHouseholdId, refreshToken, repository]);

  const refreshFromNetwork = useCallback(
    async (initial = false) => {
      if (!activeHouseholdId) {
        return;
      }
      await Promise.resolve();
      if (initial) {
        setLoading(true);
      }
      if (!isOnline) {
        if (initial) {
          setLoading(false);
        }
        setRefreshing(false);
        return;
      }
      setRefreshing(true);
      try {
        await receiptService.refreshCache(activeHouseholdId);
        setPageError(null);
      } catch (error) {
        setPageError(apiErrorKey(error));
      } finally {
        setRefreshing(false);
        if (initial) {
          setLoading(false);
        }
        reload();
      }
    },
    [activeHouseholdId, isOnline, reload, receiptService],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void refreshFromNetwork(true);
    }, 0);
    return () => clearTimeout(timer);
  }, [refreshFromNetwork]);

  return {
    activeHouseholdId,
    household,
    snapshot: snapshotState.snapshot,
    snapshotError: snapshotState.error,
    loading,
    refreshing,
    pageError,
    isOnline,
    reload,
    refreshFromNetwork,
  };
}
