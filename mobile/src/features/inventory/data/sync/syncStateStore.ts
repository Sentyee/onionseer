import { create } from 'zustand';

export type SyncPhase = 'idle' | 'syncing' | 'error';

export type SyncIndicatorStatus = 'synced' | 'pending' | 'offline' | 'syncing' | 'error';

export interface HouseholdSyncRuntime {
  householdId: string;
  phase: SyncPhase;
  pendingCount: number;
  rejectedCount: number;
  rejectionNotice: boolean;
  lastSyncedAt: string | null;
  /** Se incrementa al terminar un ciclo o cambiar contadores para refrescar la UI. */
  version: number;
}

export interface SyncCounts {
  pendingCount: number;
  rejectedCount: number;
  lastSyncedAt: string | null;
}

interface SyncRuntimeState {
  households: Record<string, HouseholdSyncRuntime>;
  beginSync(householdId: string, counts: SyncCounts): void;
  completeSync(householdId: string, params: SyncCounts & { rejectionNotice: boolean }): void;
  failSync(householdId: string, counts: SyncCounts): void;
  updateCounts(householdId: string, counts: SyncCounts): void;
  reset(): void;
}

function createRuntime(
  householdId: string,
  counts: Partial<SyncCounts> = {},
  previous?: HouseholdSyncRuntime,
): HouseholdSyncRuntime {
  return {
    householdId,
    phase: previous?.phase ?? 'idle',
    pendingCount: counts.pendingCount ?? previous?.pendingCount ?? 0,
    rejectedCount: counts.rejectedCount ?? previous?.rejectedCount ?? 0,
    rejectionNotice: previous?.rejectionNotice ?? false,
    lastSyncedAt:
      counts.lastSyncedAt !== undefined ? counts.lastSyncedAt : (previous?.lastSyncedAt ?? null),
    version: (previous?.version ?? 0) + 1,
  };
}

export const useSyncRuntimeStore = create<SyncRuntimeState>((set) => ({
  households: {},

  beginSync(householdId, counts) {
    set((state) => ({
      households: {
        ...state.households,
        [householdId]: {
          ...createRuntime(householdId, counts, state.households[householdId]),
          phase: 'syncing',
        },
      },
    }));
  },

  completeSync(householdId, params) {
    set((state) => ({
      households: {
        ...state.households,
        [householdId]: {
          ...createRuntime(householdId, params, state.households[householdId]),
          phase: 'idle',
          rejectionNotice: params.rejectionNotice,
        },
      },
    }));
  },

  failSync(householdId, counts) {
    set((state) => ({
      households: {
        ...state.households,
        [householdId]: {
          ...createRuntime(householdId, counts, state.households[householdId]),
          phase: 'error',
        },
      },
    }));
  },

  updateCounts(householdId, counts) {
    set((state) => ({
      households: {
        ...state.households,
        [householdId]: createRuntime(householdId, counts, state.households[householdId]),
      },
    }));
  },

  reset() {
    set({ households: {} });
  },
}));

export interface SyncIndicatorInput {
  phase: SyncPhase;
  pendingCount: number;
  isOnline: boolean;
}

/**
 * Estado visible del indicador: el motor manda sobre la fase y SQLite sobre
 * los pendientes. Sin conexión tiene prioridad porque no se puede sincronizar.
 */
export function deriveSyncIndicatorStatus(input: SyncIndicatorInput): SyncIndicatorStatus {
  if (!input.isOnline) {
    return 'offline';
  }
  if (input.phase === 'syncing') {
    return 'syncing';
  }
  if (input.phase === 'error') {
    return 'error';
  }
  if (input.pendingCount > 0) {
    return 'pending';
  }
  return 'synced';
}
