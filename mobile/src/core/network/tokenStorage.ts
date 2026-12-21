import * as SecureStore from 'expo-secure-store';

export interface StoredTokens {
  accessToken: string;
  refreshToken: string;
  /** Marca de tiempo (ms desde epoch) en la que caduca el access token. */
  expiresAt: number;
}

export interface TokenStorage {
  load(): Promise<StoredTokens | null>;
  save(tokens: StoredTokens): Promise<void>;
  clear(): Promise<void>;
}

export const ACCESS_TOKEN_KEY = 'onionseer.accessToken';
export const REFRESH_TOKEN_KEY = 'onionseer.refreshToken';
export const ACCESS_EXPIRES_AT_KEY = 'onionseer.accessExpiresAt';

/** Guarda los tokens en el almacén seguro del sistema (Android Keystore). */
export class SecureTokenStorage implements TokenStorage {
  async load(): Promise<StoredTokens | null> {
    const [accessToken, refreshToken, expiresAtRaw] = await Promise.all([
      SecureStore.getItemAsync(ACCESS_TOKEN_KEY),
      SecureStore.getItemAsync(REFRESH_TOKEN_KEY),
      SecureStore.getItemAsync(ACCESS_EXPIRES_AT_KEY),
    ]);
    const expiresAt = expiresAtRaw === null ? Number.NaN : Number(expiresAtRaw);
    if (!accessToken || !refreshToken || !Number.isFinite(expiresAt)) {
      return null;
    }
    return { accessToken, refreshToken, expiresAt };
  }

  async save(tokens: StoredTokens): Promise<void> {
    await Promise.all([
      SecureStore.setItemAsync(ACCESS_TOKEN_KEY, tokens.accessToken),
      SecureStore.setItemAsync(REFRESH_TOKEN_KEY, tokens.refreshToken),
      SecureStore.setItemAsync(ACCESS_EXPIRES_AT_KEY, String(tokens.expiresAt)),
    ]);
  }

  async clear(): Promise<void> {
    await Promise.all([
      SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY),
      SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
      SecureStore.deleteItemAsync(ACCESS_EXPIRES_AT_KEY),
    ]);
  }
}
