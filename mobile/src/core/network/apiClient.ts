import { ApiError, type ApiErrorCode } from './apiError';
import { TimeoutError, fetchWithTimeout } from './fetchTimeout';
import { RefreshUnavailableError, SessionExpiredError, type TokenManager } from './tokenManager';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface ApiClientOptions {
  baseUrl: string;
  tokenManager: TokenManager;
  /** Idioma activo de la app; se envía en Accept-Language. */
  getLocale: () => string;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  /** Se invoca cuando la sesión queda invalidada por el servidor. */
  onSessionExpired?: () => void;
}

export interface RequestOptions {
  method?: HttpMethod;
  body?: unknown;
  /** false para login/register/refresh, que no llevan Bearer. */
  auth?: boolean;
  /** Código de error específico del endpoint para ciertos status HTTP. */
  statusCodes?: Partial<Record<number, ApiErrorCode>>;
}

const DEFAULT_TIMEOUT_MS = 15_000;

function unavailableToApiError(error: RefreshUnavailableError): ApiError {
  if (error.kind === 'timeout') {
    return new ApiError({ status: null, code: 'timeout' });
  }
  if (error.kind === 'server') {
    return new ApiError({ status: error.status, code: 'server' });
  }
  return new ApiError({ status: null, code: 'network' });
}

/**
 * Cliente HTTP de la API.
 *
 * - Serializa el JSON y añade Accept-Language y Authorization.
 * - Ante un 401 renueva la sesión (a través del TokenManager, que garantiza un
 *   único refresh en vuelo) y reintenta la petición una sola vez.
 * - Traduce errores de red, timeout y ProblemDetail a ApiError.
 */
export class ApiClient {
  private readonly baseUrl: string;
  private readonly tokenManager: TokenManager;
  private readonly getLocale: () => string;
  private readonly fetchFn: typeof fetch;
  private readonly timeoutMs: number;
  private readonly onSessionExpired?: () => void;

  constructor(options: ApiClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.tokenManager = options.tokenManager;
    this.getLocale = options.getLocale;
    this.fetchFn = options.fetchFn ?? fetch;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.onSessionExpired = options.onSessionExpired;
  }

  request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    return this.perform<T>(path, options, true);
  }

  private notifySessionExpired(): void {
    try {
      this.onSessionExpired?.();
    } catch {
      // Un fallo del listener no debe tapar el error original.
    }
  }

  private async perform<T>(path: string, options: RequestOptions, allowRetry: boolean): Promise<T> {
    const method = options.method ?? 'GET';
    const useAuth = options.auth !== false;
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Accept-Language': this.getLocale(),
    };
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    if (useAuth) {
      try {
        const accessToken = await this.tokenManager.getAccessToken();
        headers.Authorization = `Bearer ${accessToken}`;
      } catch (error) {
        if (error instanceof SessionExpiredError) {
          this.notifySessionExpired();
          throw new ApiError({ status: 401, code: 'session_expired' });
        }
        if (error instanceof RefreshUnavailableError) {
          throw unavailableToApiError(error);
        }
        throw error;
      }
    }

    const url = `${this.baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
    let response: Response;
    try {
      response = await fetchWithTimeout(
        this.fetchFn,
        url,
        {
          method,
          headers,
          body: options.body === undefined ? undefined : JSON.stringify(options.body),
        },
        this.timeoutMs,
      );
    } catch (error) {
      if (error instanceof TimeoutError) {
        throw new ApiError({ status: null, code: 'timeout' });
      }
      throw new ApiError({ status: null, code: 'network' });
    }

    if (response.status === 401 && useAuth && allowRetry) {
      try {
        await this.tokenManager.refresh();
      } catch (error) {
        if (error instanceof SessionExpiredError) {
          this.notifySessionExpired();
          throw new ApiError({ status: 401, code: 'session_expired' });
        }
        if (error instanceof RefreshUnavailableError) {
          throw unavailableToApiError(error);
        }
        throw error;
      }
      return this.perform<T>(path, options, false);
    }

    const parsed = await this.readBody(response);
    if (!response.ok) {
      throw ApiError.fromProblem(response.status, parsed, options.statusCodes);
    }
    return parsed as T;
  }

  private async readBody(response: Response): Promise<unknown> {
    if (response.status === 204) {
      return null;
    }
    const text = await response.text();
    if (text.length === 0) {
      return null;
    }
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return null;
    }
  }
}
