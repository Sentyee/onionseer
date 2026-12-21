import type { ApiClient } from '@/src/core/network/apiClient';
import { parseTokenPair, type TokenPair } from '@/src/core/network/tokenPair';

export interface LoginInput {
  email: string;
  password: string;
}

export interface RegisterInput {
  email: string;
  password: string;
  displayName: string;
  locale: 'es' | 'en';
}

export interface AuthApi {
  login(input: LoginInput): Promise<TokenPair>;
  register(input: RegisterInput): Promise<TokenPair>;
  logout(refreshToken: string): Promise<void>;
}

export function createAuthApi(client: ApiClient): AuthApi {
  return {
    async login(input) {
      const body = await client.request<unknown>('/auth/login', {
        method: 'POST',
        body: input,
        auth: false,
        statusCodes: { 400: 'validation', 401: 'invalid_credentials' },
      });
      return parseTokenPair(body);
    },

    async register(input) {
      const body = await client.request<unknown>('/auth/register', {
        method: 'POST',
        body: input,
        auth: false,
        statusCodes: { 400: 'validation', 409: 'duplicate_email' },
      });
      return parseTokenPair(body);
    },

    async logout(refreshToken) {
      await client.request<null>('/auth/logout', {
        method: 'POST',
        body: { refreshToken },
        auth: false,
      });
    },
  };
}
