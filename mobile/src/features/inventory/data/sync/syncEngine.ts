import { ApiError } from '@/src/core/network/apiError';
import { useSyncRuntimeStore } from './syncStateStore';
import type {
  PendingSyncChange,
  PullResponse,
  PushResultMark,
  SyncApi,
  SyncRepository,
} from './syncTypes';
import { toPushChange } from './wire';

export interface SyncEngineOptions {
  repository: SyncRepository;
  api: SyncApi;
  now?: () => string;
}

export interface SyncCycleResult {
  pushedChanges: number;
  hadRejection: boolean;
  ghostsRemoved: number;
  discarded: boolean;
}

function isInvalidCursorError(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.code === 'invalid_cursor' || (error.status === 400 && error.code !== 'session_expired'))
  );
}

function pendingCounts(repository: SyncRepository, householdId: string) {
  return {
    pendingCount: repository.countPendingChanges(householdId),
    rejectedCount: repository.countRejectedChanges(householdId),
    lastSyncedAt: repository.getSyncState(householdId).lastSyncedAt,
  };
}

/**
 * Motor de sincronización por hogar: push (si hay pendientes) y después pull.
 *
 * - Un mutex por hogar garantiza una sola sincronización a la vez; si llega
 *   otro disparo mientras una está en curso, se marca una segunda pasada.
 * - Un error de red/HTTP no marca filas: solo deja el estado en error.
 * - Un rechazo del push fuerza un pull completo para reconciliar el servidor.
 */
export class SyncEngine {
  private readonly repository: SyncRepository;
  private readonly api: SyncApi;
  private readonly now: () => string;
  private readonly running = new Map<string, Promise<SyncCycleResult>>();
  private readonly rerunRequested = new Set<string>();

  constructor(options: SyncEngineOptions) {
    this.repository = options.repository;
    this.api = options.api;
    this.now = options.now ?? (() => new Date().toISOString());
  }

  sync(householdId: string): Promise<SyncCycleResult> {
    const current = this.running.get(householdId);
    if (current) {
      this.rerunRequested.add(householdId);
      return current;
    }
    const promise = this.runLoop(householdId);
    const cleanup = () => {
      if (this.running.get(householdId) === promise) {
        this.running.delete(householdId);
      }
    };
    promise.then(cleanup, cleanup);
    this.running.set(householdId, promise);
    return promise;
  }

  private async runLoop(householdId: string): Promise<SyncCycleResult> {
    try {
      let result: SyncCycleResult;
      for (;;) {
        this.rerunRequested.delete(householdId);
        result = await this.runCycle(householdId);
        if (
          !this.rerunRequested.has(householdId) ||
          !this.repository.isHouseholdPresent(householdId)
        ) {
          this.rerunRequested.delete(householdId);
          return result;
        }
      }
    } catch (error) {
      this.rerunRequested.delete(householdId);
      throw error;
    }
  }

  private async runCycle(householdId: string): Promise<SyncCycleResult> {
    if (!this.repository.isHouseholdPresent(householdId)) {
      return { pushedChanges: 0, hadRejection: false, ghostsRemoved: 0, discarded: true };
    }

    useSyncRuntimeStore
      .getState()
      .beginSync(householdId, pendingCounts(this.repository, householdId));

    try {
      const pushResult = await this.push(householdId);
      if (pushResult.discarded) {
        return {
          pushedChanges: 0,
          hadRejection: false,
          ghostsRemoved: 0,
          discarded: true,
        };
      }
      const forceFull =
        pushResult.hadRejection || this.repository.countRejectedChanges(householdId) > 0;
      const pullResult = await this.pull(householdId, forceFull);
      if (pullResult.discarded) {
        return {
          pushedChanges: pushResult.pushedChanges,
          hadRejection: pushResult.hadRejection,
          ghostsRemoved: 0,
          discarded: true,
        };
      }

      const result: SyncCycleResult = {
        pushedChanges: pushResult.pushedChanges,
        hadRejection: pushResult.hadRejection,
        ghostsRemoved: pullResult.ghostsRemoved,
        discarded: false,
      };
      useSyncRuntimeStore.getState().completeSync(householdId, {
        ...pendingCounts(this.repository, householdId),
        rejectionNotice: pushResult.hadRejection || pullResult.ghostsRemoved > 0,
      });
      return result;
    } catch (error) {
      if (this.repository.isHouseholdPresent(householdId)) {
        useSyncRuntimeStore
          .getState()
          .failSync(householdId, pendingCounts(this.repository, householdId));
      }
      throw error;
    }
  }

  private async push(householdId: string): Promise<{
    pushedChanges: number;
    hadRejection: boolean;
    discarded: boolean;
  }> {
    const pending: PendingSyncChange[] = this.repository.listPendingChanges(householdId);
    if (pending.length === 0) {
      return { pushedChanges: 0, hadRejection: false, discarded: false };
    }

    const requestChanges = pending.map(toPushChange);
    const results = await this.api.push(householdId, requestChanges);

    if (results.length !== pending.length) {
      throw new Error('Respuesta de push incompleta');
    }
    for (let index = 0; index < pending.length; index += 1) {
      const change = pending[index];
      const result = results[index];
      if (result.entity !== change.entity || result.id !== change.id) {
        throw new Error('Respuesta de push desalineada');
      }
    }

    if (!this.repository.isHouseholdPresent(householdId)) {
      return { pushedChanges: 0, hadRejection: false, discarded: true };
    }

    const marks: PushResultMark[] = pending.map((change, index) => ({
      entity: change.entity,
      id: change.id,
      operation: change.operation,
      revision: change.revision,
      status: results[index].status,
      reason: results[index].reason,
    }));
    this.repository.applyPushResults(householdId, marks);
    return {
      pushedChanges: pending.length,
      hadRejection: marks.some((mark) => mark.status === 'REJECTED'),
      discarded: false,
    };
  }

  private async pull(
    householdId: string,
    forceFull: boolean,
  ): Promise<{ ghostsRemoved: number; discarded: boolean }> {
    let since = forceFull ? null : this.repository.getSyncState(householdId).cursor;
    let fullPull = since === null;
    let response: PullResponse;
    try {
      response = await this.api.pull(householdId, since);
    } catch (error) {
      if (since !== null && isInvalidCursorError(error)) {
        this.repository.clearCursor(householdId);
        if (!this.repository.isHouseholdPresent(householdId)) {
          return { ghostsRemoved: 0, discarded: true };
        }
        since = null;
        fullPull = true;
        response = await this.api.pull(householdId, null);
      } else {
        throw error;
      }
    }

    if (!this.repository.isHouseholdPresent(householdId)) {
      return { ghostsRemoved: 0, discarded: true };
    }

    const summary = this.repository.applyPull(householdId, {
      changes: response.changes,
      nextCursor: response.nextCursor,
      lastSyncedAt: this.now(),
      fullPull,
    });
    return { ghostsRemoved: summary.ghostsRemoved, discarded: false };
  }
}
