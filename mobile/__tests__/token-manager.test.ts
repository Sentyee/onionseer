import {
  RefreshUnavailableError,
  SessionExpiredError,
  TokenManager,
} from '@/src/core/network/tokenManager';
import type { StoredTokens, TokenStorage } from '@/src/core/network/tokenStorage';

class MemoryTokenStorage implements TokenStorage {
  tokens: StoredTokens | null = null;
  saveCalls = 0;
  clearCalls = 0;

  async load(): Promise<StoredTokens | null> {
    return this.tokens;
  }

  async save(tokens: StoredTokens): Promise<void> {
    this.tokens = tokens;
    this.saveCalls += 1;
  }

  async clear(): Promise<void> {
    this.tokens = null;
    this.clearCalls += 1;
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
const NOW = 1_000;
const PAIR = {
  accessToken: 'new-access',
  refreshToken: 'new-refresh',
  expiresIn: 900,
  tokenType: 'Bearer',
};

const expiredTokens: StoredTokens = {
  accessToken: 'old-access',
  refreshToken: 'old-refresh',
  expiresAt: NOW - 1_000,
};

const freshTokens: StoredTokens = {
  accessToken: 'fresh-access',
  refreshToken: 'fresh-refresh',
  expiresAt: NOW + 900_000,
};

function createManager(
  storage: TokenStorage,
  fetchFn: typeof fetch,
  clockSkewMs = 30_000,
): TokenManager {
  return new TokenManager({
    baseUrl: BASE_URL,
    storage,
    fetchFn,
    now: () => NOW,
    timeoutMs: 0,
    clockSkewMs,
  });
}

describe('TokenManager', () => {
  it('devuelve el access token vigente sin llamar a refresh', async () => {
    const storage = new MemoryTokenStorage();
    storage.tokens = { ...freshTokens };
    const fetchFn = jest.fn();

    const manager = createManager(storage, fetchFn as unknown as typeof fetch);
    const token = await manager.getAccessToken();

    expect(token).toBe('fresh-access');
    expect(fetchFn).not.toHaveBeenCalled();
    expect(storage.saveCalls).toBe(0);
  });

  it('serializa refresh concurrentes en una sola petición y persiste la rotación', async () => {
    const storage = new MemoryTokenStorage();
    storage.tokens = { ...expiredTokens };
    const fetchFn = jest.fn(async () => jsonResponse(200, PAIR));

    const manager = createManager(storage, fetchFn as unknown as typeof fetch);
    const tokens = await Promise.all([
      manager.getAccessToken(),
      manager.getAccessToken(),
      manager.getAccessToken(),
    ]);

    expect(tokens).toEqual(['new-access', 'new-access', 'new-access']);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${BASE_URL}/auth/refresh`);
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({ refreshToken: 'old-refresh' });
    expect(storage.tokens).toEqual({
      accessToken: 'new-access',
      refreshToken: 'new-refresh',
      expiresAt: NOW + 900_000,
    });
    expect(storage.saveCalls).toBe(1);
  });

  it('varios refresh() directos simultáneos también comparten una sola llamada', async () => {
    const storage = new MemoryTokenStorage();
    storage.tokens = { ...expiredTokens };
    const fetchFn = jest.fn(async () => jsonResponse(200, PAIR));

    const manager = createManager(storage, fetchFn as unknown as typeof fetch);
    await Promise.all([manager.refresh(), manager.refresh(), manager.refresh()]);

    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('un refresh rechazado con 401 limpia los tokens y lanza SessionExpiredError', async () => {
    const storage = new MemoryTokenStorage();
    storage.tokens = { ...expiredTokens };
    const fetchFn = jest.fn(async () => jsonResponse(401, { detail: 'invalid' }));

    const manager = createManager(storage, fetchFn as unknown as typeof fetch);
    await expect(manager.getAccessToken()).rejects.toBeInstanceOf(SessionExpiredError);

    expect(storage.tokens).toBeNull();
    expect(storage.clearCalls).toBe(1);
    await expect(manager.getAccessToken()).rejects.toBeInstanceOf(SessionExpiredError);
    // No se reintenta el refresh sin tokens.
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('un fallo de red durante refresh conserva la sesión y permite reintentar después', async () => {
    const storage = new MemoryTokenStorage();
    storage.tokens = { ...expiredTokens };
    const fetchFn = jest
      .fn()
      .mockRejectedValueOnce(new TypeError('Network request failed'))
      .mockResolvedValueOnce(jsonResponse(200, PAIR));

    const manager = createManager(storage, fetchFn as unknown as typeof fetch);
    await expect(manager.refresh()).rejects.toBeInstanceOf(RefreshUnavailableError);
    expect(storage.tokens).toEqual(expiredTokens);
    expect(storage.clearCalls).toBe(0);

    const token = await manager.getAccessToken();
    expect(token).toBe('new-access');
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('un 500 del servidor durante refresh conserva los tokens', async () => {
    const storage = new MemoryTokenStorage();
    storage.tokens = { ...expiredTokens };
    const fetchFn = jest.fn(async () => jsonResponse(503, { detail: 'down' }));

    const manager = createManager(storage, fetchFn as unknown as typeof fetch);
    await expect(manager.refresh()).rejects.toMatchObject({
      name: 'RefreshUnavailableError',
      kind: 'server',
      status: 503,
    });
    expect(storage.tokens).toEqual(expiredTokens);
  });

  it('setTokens guarda el par con su caducidad calculada', async () => {
    const storage = new MemoryTokenStorage();
    const fetchFn = jest.fn();
    const manager = createManager(storage, fetchFn as unknown as typeof fetch);

    const saved = await manager.setTokens(PAIR);

    expect(saved.expiresAt).toBe(NOW + 900_000);
    expect(storage.tokens).toEqual(saved);
    expect(manager.hasFreshAccessToken()).toBe(true);
  });

  it('sin tokens guardados getAccessToken lanza SessionExpiredError', async () => {
    const storage = new MemoryTokenStorage();
    const fetchFn = jest.fn();
    const manager = createManager(storage, fetchFn as unknown as typeof fetch);

    await expect(manager.getAccessToken()).rejects.toBeInstanceOf(SessionExpiredError);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
