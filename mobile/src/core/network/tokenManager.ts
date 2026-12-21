import { TimeoutError, fetchWithTimeout } from './fetchTimeout';
import { parseTokenPair, type TokenPair } from './tokenPair';
import type { StoredTokens, TokenStorage } from './tokenStorage';

/** El servidor rechazó el refresh token (caducado, revocado o reutilizado). */
export class SessionExpiredError extends Error {
  constructor() {
    super('session_expired');
    this.name = 'SessionExpiredError';
  }
}

/** No se pudo contactar con el servidor para renovar; la sesión se conserva. */
export class RefreshUnavailableError extends Error {
  readonly kind: 'network' | 'timeout' | 'server';
  readonly status: number | null;

  constructor(kind: 'network' | 'timeout' | 'server', status: number | null = null) {
    super(`refresh_unavailable:${kind}`);
    this.name = 'RefreshUnavailableError';
    this.kind = kind;
    this.status = status;
  }
}

export interface TokenManagerOptions {
  baseUrl: string;
  storage: TokenStorage;
  fetchFn?: typeof fetch;
  now?: () => number;
  timeoutMs?: number;
  clockSkewMs?: number;
}

const DEFAULT_SKEW_MS = 30_000;
const DEFAULT_TIMEOUT_MS = 15_000;

/**
 * Dueño de los tokens y del refresh rotatorio.
 *
 * El refresh es serializado: todas las peticiones que necesiten renovar a la
 * vez comparten la misma promesa y, por tanto, una sola llamada a
 * /auth/refresh. Dos refresh simultáneos con el mismo refresh token harían que
 * el backend detectara reuso y revocara la sesión.
 *
 * Si el refresh falla por red o 5xx no se borran los tokens: la app sigue
 * autenticada en local y reintentará cuando vuelva la conexión. Solo un
 * rechazo del servidor (401/400) invalida la sesión.
 */
export class TokenManager {
  private readonly baseUrl: string;
  private readonly storage: TokenStorage;
  private readonly fetchFn: typeof fetch;
  private readonly now: () => number;
  private readonly timeoutMs: number;
  private readonly clockSkewMs: number;

  private tokens: StoredTokens | null = null;
  private loaded = false;
  private loadPromise: Promise<StoredTokens | null> | null = null;
  private refreshPromise: Promise<StoredTokens> | null = null;

  constructor(options: TokenManagerOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.storage = options.storage;
    this.fetchFn = options.fetchFn ?? fetch;
    this.now = options.now ?? (() => Date.now());
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.clockSkewMs = options.clockSkewMs ?? DEFAULT_SKEW_MS;
  }

  /** Carga los tokens del almacén seguro una sola vez (single-flight). */
  async load(): Promise<StoredTokens | null> {
    if (this.loaded) {
      return this.tokens;
    }
    if (!this.loadPromise) {
      this.loadPromise = this.storage
        .load()
        .then((stored) => {
          this.tokens = stored;
          this.loaded = true;
          return stored;
        })
        .finally(() => {
          this.loadPromise = null;
        });
    }
    return this.loadPromise;
  }

  getCachedTokens(): StoredTokens | null {
    return this.tokens;
  }

  hasFreshAccessToken(): boolean {
    if (!this.tokens) {
      return false;
    }
    return this.tokens.expiresAt - this.now() > this.clockSkewMs;
  }

  /** Guarda un par recién emitido por login/register/refresh. */
  async setTokens(pair: TokenPair): Promise<StoredTokens> {
    const next: StoredTokens = {
      accessToken: pair.accessToken,
      refreshToken: pair.refreshToken,
      expiresAt: this.now() + pair.expiresIn * 1000,
    };
    await this.storage.save(next);
    this.tokens = next;
    this.loaded = true;
    return next;
  }

  async getRefreshToken(): Promise<string | null> {
    const tokens = await this.load();
    return tokens?.refreshToken ?? null;
  }

  /** Devuelve un access token usable, renovándolo si está caducado o a punto de caducar. */
  async getAccessToken(): Promise<string> {
    const tokens = await this.load();
    if (!tokens) {
      throw new SessionExpiredError();
    }
    if (tokens.expiresAt - this.now() > this.clockSkewMs) {
      return tokens.accessToken;
    }
    const refreshed = await this.refresh();
    return refreshed.accessToken;
  }

  /**
   * Renueva la sesión. Llamadas concurrentes comparten la misma promesa.
   */
  refresh(): Promise<StoredTokens> {
    if (this.refreshPromise) {
      return this.refreshPromise;
    }
    const promise = this.performRefresh();
    this.refreshPromise = promise;
    const release = () => {
      if (this.refreshPromise === promise) {
        this.refreshPromise = null;
      }
    };
    // Se registra el manejador de rechazo para que la promesa auxiliar no
    // quede como rechazo no gestionado; el error sigue llegando a los llamantes.
    promise.then(release, release);
    return promise;
  }

  private async performRefresh(): Promise<StoredTokens> {
    const current = await this.load();
    if (!current) {
      throw new SessionExpiredError();
    }

    let response: Response;
    try {
      response = await fetchWithTimeout(
        this.fetchFn,
        `${this.baseUrl}/auth/refresh`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ refreshToken: current.refreshToken }),
        },
        this.timeoutMs,
      );
    } catch (error) {
      if (error instanceof TimeoutError) {
        throw new RefreshUnavailableError('timeout');
      }
      throw new RefreshUnavailableError('network');
    }

    if (response.status === 400 || response.status === 401) {
      await this.clear();
      throw new SessionExpiredError();
    }
    if (!response.ok) {
      throw new RefreshUnavailableError('server', response.status);
    }

    let pair: TokenPair;
    try {
      pair = parseTokenPair(await response.json());
    } catch {
      throw new RefreshUnavailableError('server', response.status);
    }
    try {
      return await this.setTokens(pair);
    } catch {
      // Si falla el almacén seguro no podemos garantizar la rotación persistida.
      throw new RefreshUnavailableError('server', response.status);
    }
  }

  /** Borra los tokens de memoria y del almacén seguro. */
  async clear(): Promise<void> {
    this.tokens = null;
    this.loaded = true;
    try {
      await this.storage.clear();
    } catch {
      // La sesión local ya está limpia en memoria; no bloqueamos el logout.
    }
  }
}
