export interface SyncSchedulerEngine {
  sync(householdId: string): Promise<unknown>;
}

export interface SyncSchedulerOptions {
  engine: SyncSchedulerEngine;
  debounceMs?: number;
  isOnline?: () => Promise<boolean>;
}

export const DEFAULT_SYNC_DEBOUNCE_MS = 1000;

/**
 * Disparador de sincronizaciones con debounce para cambios locales y disparo
 * inmediato para gestos manuales/entrada en primer plano/conectividad.
 * El mutex real vive en SyncEngine; aquí solo se agrupan ráfagas locales.
 */
export class SyncScheduler {
  private readonly engine: SyncSchedulerEngine;
  private readonly debounceMs: number;
  private readonly isOnline: () => Promise<boolean>;
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(options: SyncSchedulerOptions) {
    this.engine = options.engine;
    this.debounceMs = options.debounceMs ?? DEFAULT_SYNC_DEBOUNCE_MS;
    this.isOnline = options.isOnline ?? (async () => true);
  }

  notifyLocalChange(householdId: string): void {
    const existing = this.timers.get(householdId);
    if (existing !== undefined) {
      clearTimeout(existing);
    }
    const timer = setTimeout(() => {
      this.timers.delete(householdId);
      void this.runSafely(householdId);
    }, this.debounceMs);
    this.timers.set(householdId, timer);
  }

  async triggerNow(householdId: string): Promise<void> {
    this.cancel(householdId);
    await this.runSafely(householdId);
  }

  cancel(householdId: string): void {
    const timer = this.timers.get(householdId);
    if (timer !== undefined) {
      clearTimeout(timer);
      this.timers.delete(householdId);
    }
  }

  cancelAll(): void {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
  }

  private async runSafely(householdId: string): Promise<void> {
    try {
      if (!(await this.isOnline())) {
        return;
      }
      await this.engine.sync(householdId);
    } catch {
      // El motor ya dejó el estado en error; aquí no propagamos a un timer.
    }
  }
}
