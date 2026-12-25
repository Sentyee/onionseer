import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import type { NutritionTargets } from '@/src/features/nutrition/domain/nutritionTargets';
import { getNutritionTargetsService } from '@/src/services';

export type NutritionTargetsPhase = 'loading' | 'ready' | 'missing' | 'error';

export interface NutritionTargetsState {
  targets: NutritionTargets | null;
  phase: NutritionTargetsPhase;
  errorKey: string | null;
  retry: () => void;
}

/**
 * Lee la configuración nutricional cacheada en SQLite y se suscribe a los
 * cambios que guarda el servicio global (disparadores de sesión, primer plano
 * y red). Sin caché ni red deja un estado controlado, nunca valores inventados.
 */
export function useNutritionTargets(): NutritionTargetsState {
  const service = getNutritionTargetsService();
  const [targets, setTargets] = useState<NutritionTargets | null>(() => service.getCached());
  const [phase, setPhase] = useState<NutritionTargetsPhase>(() =>
    service.getCached() !== null ? 'ready' : 'loading',
  );
  const [errorKey, setErrorKey] = useState<string | null>(null);

  const refreshFromCache = useCallback(() => {
    const cached = service.getCached();
    setTargets(cached);
    setPhase((previous) => {
      if (cached !== null) {
        return 'ready';
      }
      return previous === 'error' ? 'error' : previous === 'loading' ? 'loading' : 'missing';
    });
  }, [service]);

  const runSync = useCallback(async () => {
    setErrorKey(null);
    if (service.getCached() === null) {
      setPhase('loading');
    }
    try {
      const result = await service.sync();
      const cached = result.targets ?? service.getCached();
      setTargets(cached);
      if (cached !== null) {
        setPhase('ready');
      } else {
        setPhase('missing');
      }
    } catch {
      const cached = service.getCached();
      setTargets(cached);
      setErrorKey('nutrition.errors.targets');
      setPhase(cached !== null ? 'ready' : 'error');
    }
  }, [service]);

  useEffect(() => {
    let active = true;
    const unsubscribe = service.subscribe(refreshFromCache);
    const appStateSubscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        refreshFromCache();
      }
    });
    if (service.getCached() === null) {
      void Promise.resolve().then(() => {
        if (active) {
          void runSync();
        }
      });
    }
    return () => {
      active = false;
      unsubscribe();
      appStateSubscription.remove();
    };
  }, [service, refreshFromCache, runSync]);

  const retry = useCallback(() => {
    void runSync();
  }, [runSync]);

  return { targets, phase, errorKey, retry };
}
