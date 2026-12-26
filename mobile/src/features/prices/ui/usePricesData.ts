import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';

import { apiErrorKey } from '@/src/core/network/apiError';
import { useIsOnline } from '@/src/core/network/useIsOnline';
import { useSessionStore } from '@/src/features/auth/data/sessionStore';
import type { Household } from '@/src/features/household/domain/household';
import { listCachedHouseholds } from '@/src/features/household/data/householdRepository';
import { subscribeLocalDataChanges } from '@/src/features/inventory/data/localChangeNotifier';
import { getAppDatabase, getPricesLocalRepository, getReceiptService } from '@/src/services';
import type { PricesLocalSnapshot } from '../domain/types';

export interface PricesDataState {
  activeHouseholdId: string | null;
  household: Household | null;
  snapshot: PricesLocalSnapshot | null;
  snapshotError: boolean;
  loading: boolean;
  refreshing: boolean;
  pageError: string | null;
  isOnline: boolean;
  reload: () => void;
  refreshFromNetwork: (initial?: boolean) => Promise<void>;
}

/**
 * Carga local de precios (solo SQLite) con refresco de la caché de tickets
 * cuando hay red. Las pantallas nunca pintan con datos de red directos: el
 * refresco actualiza SQLite y después se vuelve a leer el snapshot.
 */
export function usePricesData(): PricesDataState {
  const isOnline = useIsOnline();
  const activeHouseholdId = useSessionStore((state) => state.activeHouseholdId);
  const repository = getPricesLocalRepository();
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
