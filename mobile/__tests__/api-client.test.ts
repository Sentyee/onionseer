import { ApiClient } from '@/src/core/network/apiClient';
import { ApiError, apiErrorKey } from '@/src/core/network/apiError';
import { TokenManager } from '@/src/core/network/tokenManager';
import type { StoredTokens, TokenStorage } from '@/src/core/network/tokenStorage';

class MemoryTokenStorage implements TokenStorage {
  tokens: StoredTokens | null = null;

  async load(): Promise<StoredTokens | null> {
    return this.tokens;
  }

  async save(tokens: StoredTokens): Promise<void> {
    this.tokens = tokens;
  }

  async clear(): Promise<void> {
    this.tokens = null;
  }
}

function jsonResponse(status: number, body: unknown): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

const BASE_URL = 'http://api.test/api/v1';
const NOW = 10_000;
const FRESH: StoredTokens = {
  accessToken: 'access-1',
  refreshToken: 'refresh-1',
  expiresAt: NOW + 900_000,
};
const ROTATED = {
  accessToken: 'access-2',
  refreshToken: 'refresh-2',
  expiresIn: 900,
  tokenType: 'Bearer',
};

function createClient(
  fetchFn: jest.Mock,
  options: { onSessionExpired?: () => void; locale?: string; timeoutMs?: number } = {},
) {
  const storage = new MemoryTokenStorage();
  storage.tokens = { ...FRESH };
  const tokenManager = new TokenManager({
    baseUrl: BASE_URL,
    storage,
    fetchFn: fetchFn as unknown as typeof fetch,
    now: () => NOW,
    timeoutMs: 0,
  });
  const client = new ApiClient({
    baseUrl: `${BASE_URL}/`,
    tokenManager,
    getLocale: () => options.locale ?? 'es',
    fetchFn: fetchFn as unknown as typeof fetch,
    timeoutMs: options.timeoutMs ?? 0,
    onSessionExpired: options.onSessionExpired,
  });
  return { client, storage, tokenManager };
}

describe('ApiClient', () => {
  it('añade Bearer, Accept-Language y serializa el cuerpo', async () => {
    const fetchFn = jest.fn(async () => jsonResponse(200, { ok: true }));
    const { client } = createClient(fetchFn, { locale: 'en' });

    const result = await client.request<{ ok: boolean }>('/things', {
      method: 'POST',
      body: { name: 'Casa' },
    });

    expect(result).toEqual({ ok: true });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${BASE_URL}/things`);
    expect(init.method).toBe('POST');
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer access-1');
    expect(headers['Accept-Language']).toBe('en');
    expect(headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(String(init.body))).toEqual({ name: 'Casa' });
  });

  it('no envía Authorization cuando auth es false', async () => {
    const fetchFn = jest.fn(async () => jsonResponse(200, { token: 'x' }));
    const { client } = createClient(fetchFn);

    await client.request('/auth/login', { method: 'POST', body: {}, auth: false });

    const [, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBeUndefined();
  });

  it('traduce ProblemDetail a ApiError con código traducible y errores de campo', async () => {
    const fetchFn = jest.fn(async () =>
      jsonResponse(409, {
        status: 409,
        title: 'Conflict',
        detail: 'Ya existe una cuenta con ese correo.',
        errors: [{ field: 'email', message: 'duplicado' }],
      }),
    );
    const { client } = createClient(fetchFn);

    try {
      await client.request('/auth/register', {
        method: 'POST',
        body: {},
        auth: false,
        statusCodes: { 409: 'duplicate_email' },
      });
      throw new Error('debía fallar');
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      const apiError = error as ApiError;
      expect(apiError.status).toBe(409);
      expect(apiError.code).toBe('duplicate_email');
      expect(apiError.detail).toBe('Ya existe una cuenta con ese correo.');
      expect(apiError.fieldErrors).toEqual([{ field: 'email', message: 'duplicado' }]);
      expect(apiErrorKey(apiError)).toBe('errors.duplicate_email');
    }
  });

  it('usa validation cuando un 400 trae lista de errores de campos', async () => {
    const fetchFn = jest.fn(async () =>
      jsonResponse(400, { errors: [{ field: 'name', message: 'obligatorio' }] }),
    );
    const { client } = createClient(fetchFn);

    await expect(client.request('/things', { auth: false })).rejects.toMatchObject({
      status: 400,
      code: 'validation',
    });
  });

  it('traduce un 429 a rate_limited sin depender del cuerpo', async () => {
    const fetchFn = jest.fn(async () =>
      jsonResponse(429, { status: 429, detail: 'Demasiados intentos.' }),
    );
    const { client } = createClient(fetchFn);

    const error = await client
      .request('/auth/login', { method: 'POST', body: {}, auth: false })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 429, code: 'rate_limited' });
    expect(apiErrorKey(error)).toBe('errors.rate_limited');
  });

  it('ante un 401 renueva con un solo refresh y reintenta la petición', async () => {
    const refreshCalls: string[] = [];
    const fetchFn = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh')) {
        refreshCalls.push(url);
        return jsonResponse(200, ROTATED);
      }
      const headers = (init?.headers ?? {}) as Record<string, string>;
      if (headers.Authorization === 'Bearer access-2') {
        return jsonResponse(200, { ok: true, url });
      }
      return jsonResponse(401, { detail: 'unauthorized' });
    });
    const { client } = createClient(fetchFn);

    const result = await client.request<{ ok: boolean; url: string }>('/things');

    expect(result.ok).toBe(true);
    expect(refreshCalls).toHaveLength(1);
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it('dos peticiones que reciben 401 a la vez comparten un único refresh', async () => {
    let refreshCount = 0;
    const fetchFn = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh')) {
        refreshCount += 1;
        return jsonResponse(200, ROTATED);
      }
      const headers = (init?.headers ?? {}) as Record<string, string>;
      if (headers.Authorization === 'Bearer access-2') {
        return jsonResponse(200, { ok: true, url });
      }
      return jsonResponse(401, { detail: 'unauthorized' });
    });
    const { client } = createClient(fetchFn);

    const [first, second] = await Promise.all([
      client.request<{ ok: boolean }>('/things/1'),
      client.request<{ ok: boolean }>('/things/2'),
    ]);

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(refreshCount).toBe(1);
  });

  it('si el refresh es rechazado notifica la sesión caducada y no reintenta', async () => {
    const fetchFn = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh')) {
        return jsonResponse(401, { detail: 'invalid refresh token' });
      }
      return jsonResponse(401, { detail: 'unauthorized' });
    });
    const onSessionExpired = jest.fn();
    const { client, storage } = createClient(fetchFn, { onSessionExpired });

    await expect(client.request('/things')).rejects.toMatchObject({
      status: 401,
      code: 'session_expired',
    });

    expect(onSessionExpired).toHaveBeenCalledTimes(1);
    expect(storage.tokens).toBeNull();
    // petición original + refresh fallido, sin reintento
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('convierte un fallo de conectividad en ApiError network', async () => {
    const fetchFn = jest.fn(async () => {
      throw new TypeError('Network request failed');
    });
    const { client } = createClient(fetchFn);

    await expect(client.request('/things', { auth: false })).rejects.toMatchObject({
      status: null,
      code: 'network',
    });
  });

  it('convierte un timeout en ApiError timeout', async () => {
    const fetchFn = jest.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const error = new Error('Aborted');
          error.name = 'AbortError';
          reject(error);
        });
      });
    });
    const { client } = createClient(fetchFn as unknown as jest.Mock, { timeoutMs: 5 });

    await expect(client.request('/things', { auth: false })).rejects.toMatchObject({
      status: null,
      code: 'timeout',
    });
  });

  it('devuelve null en respuestas 204 sin cuerpo', async () => {
    const fetchFn = jest.fn(async () => ({
      status: 204,
      ok: true,
      text: async () => '',
    }));
    const { client } = createClient(fetchFn as unknown as jest.Mock);

    await expect(client.request('/things', { method: 'DELETE' })).resolves.toBeNull();
  });
});
