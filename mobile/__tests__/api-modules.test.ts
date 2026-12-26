import type { ApiClient } from '@/src/core/network/apiClient';
import { createAuthApi } from '@/src/features/auth/data/authApi';
import { createHouseholdApi } from '@/src/features/household/data/householdApi';
import {
  findHouseholdIndex,
  parseHousehold,
  parsePagedHouseholds,
  type Household,
} from '@/src/features/household/domain/household';

const HOUSEHOLD: Household = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Casa',
  currency: 'EUR',
  timezone: 'Europe/Madrid',
  role: 'ADMIN',
  createdAt: '2026-01-01T10:00:00Z',
  updatedAt: '2026-01-01T10:00:00Z',
};

function stubClient(request: jest.Mock): ApiClient {
  return { request } as unknown as ApiClient;
}

describe('dominio de hogares', () => {
  it('parsea un hogar válido y rechaza respuestas incompletas', () => {
    expect(parseHousehold(HOUSEHOLD)).toEqual(HOUSEHOLD);
    expect(() => parseHousehold({ ...HOUSEHOLD, role: 'OWNER' })).toThrow();
    expect(() => parseHousehold(null)).toThrow();
    expect(() => parseHousehold({ id: 3 })).toThrow();
  });

  it('parsea páginas de hogares con valores por defecto razonables', () => {
    const parsed = parsePagedHouseholds({ content: [HOUSEHOLD] });
    expect(parsed.content).toHaveLength(1);
    expect(parsed.totalPages).toBe(1);
    expect(parsed.page).toBe(0);
    expect(() => parsePagedHouseholds({ content: 'no' })).toThrow();
  });

  it('findHouseholdIndex localiza el hogar activo', () => {
    expect(findHouseholdIndex([HOUSEHOLD], HOUSEHOLD.id)).toBe(0);
    expect(findHouseholdIndex([HOUSEHOLD], 'otro')).toBe(-1);
    expect(findHouseholdIndex([HOUSEHOLD], null)).toBe(-1);
  });
});

describe('API de hogares', () => {
  it('listAll recorre todas las páginas con size=100', async () => {
    const request = jest.fn(async (path: string) => {
      if (path === '/households?page=0&size=100') {
        return { content: [HOUSEHOLD], page: 0, size: 100, totalElements: 2, totalPages: 2 };
      }
      return {
        content: [{ ...HOUSEHOLD, id: '22222222-2222-4222-8222-222222222222', name: 'Playa' }],
        page: 1,
        size: 100,
        totalElements: 2,
        totalPages: 2,
      };
    });
    const api = createHouseholdApi(stubClient(request));

    const result = await api.listAll();

    expect(result.map((household) => household.name)).toEqual(['Casa', 'Playa']);
    expect(request).toHaveBeenNthCalledWith(1, '/households?page=0&size=100');
    expect(request).toHaveBeenNthCalledWith(2, '/households?page=1&size=100');
  });

  it('create envía el nombre y mapea el error de validación', async () => {
    const request = jest.fn(async () => HOUSEHOLD);
    const api = createHouseholdApi(stubClient(request));

    await expect(api.create('Casa')).resolves.toEqual(HOUSEHOLD);
    expect(request).toHaveBeenCalledWith('/households', {
      method: 'POST',
      body: { name: 'Casa' },
      statusCodes: { 400: 'validation' },
    });
  });

  it('join envía el código y traduce sus errores específicos', async () => {
    const request = jest.fn(async () => HOUSEHOLD);
    const api = createHouseholdApi(stubClient(request));

    await expect(api.join('ABC123')).resolves.toEqual(HOUSEHOLD);
    expect(request).toHaveBeenCalledWith('/households/join', {
      method: 'POST',
      body: { code: 'ABC123' },
      statusCodes: { 400: 'invalid_invitation', 409: 'already_member' },
    });
  });
});

describe('API de autenticación', () => {
  it('login y register devuelven un TokenPair validado y sin Bearer', async () => {
    const pair = {
      accessToken: 'access',
      refreshToken: 'refresh',
      expiresIn: 900,
      tokenType: 'Bearer',
    };
    const request = jest.fn(async () => pair);
    const api = createAuthApi(stubClient(request));

    await expect(api.login({ email: 'a@b.co', password: 'x' })).resolves.toEqual(pair);
    expect(request).toHaveBeenCalledWith('/auth/login', {
      method: 'POST',
      body: { email: 'a@b.co', password: 'x' },
      auth: false,
      statusCodes: { 400: 'validation', 401: 'invalid_credentials' },
    });

    await api.register({
      email: 'a@b.co',
      password: 'contraseña',
      displayName: 'Ana',
      locale: 'es',
    });
    expect(request).toHaveBeenLastCalledWith('/auth/register', {
      method: 'POST',
      body: {
        email: 'a@b.co',
        password: 'contraseña',
        displayName: 'Ana',
        locale: 'es',
      },
      auth: false,
      statusCodes: { 400: 'validation', 409: 'duplicate_email' },
    });
  });

  it('rechaza una respuesta de tokens mal formada', async () => {
    const request = jest.fn(async () => ({ accessToken: 'solo-uno' }));
    const api = createAuthApi(stubClient(request));

    await expect(api.login({ email: 'a@b.co', password: 'x' })).rejects.toThrow();
  });

  it('logout envía el refresh token sin Bearer', async () => {
    const request = jest.fn(async () => null);
    const api = createAuthApi(stubClient(request));

    await api.logout('refresh-1');

    expect(request).toHaveBeenCalledWith('/auth/logout', {
      method: 'POST',
      body: { refreshToken: 'refresh-1' },
      auth: false,
    });
  });

  it('forgotPassword envía el correo sin Bearer y traduce validación y límite', async () => {
    const request = jest.fn(async () => null);
    const api = createAuthApi(stubClient(request));

    await api.forgotPassword('ana@example.com');

    expect(request).toHaveBeenCalledWith('/auth/password/forgot', {
      method: 'POST',
      body: { email: 'ana@example.com' },
      auth: false,
      statusCodes: { 400: 'validation', 429: 'rate_limited' },
    });
  });

  it('resetPassword envía token y contraseña nueva con error de enlace inválido', async () => {
    const request = jest.fn(async () => null);
    const api = createAuthApi(stubClient(request));

    await api.resetPassword('token-1', 'nueva123');

    expect(request).toHaveBeenCalledWith('/auth/password/reset', {
      method: 'POST',
      body: { token: 'token-1', newPassword: 'nueva123' },
      auth: false,
      statusCodes: { 400: 'invalid_password_reset', 429: 'rate_limited' },
    });
  });

  it('deleteAccount llama a DELETE /users/me con Bearer y traduce el conflicto', async () => {
    const request = jest.fn(async () => null);
    const api = createAuthApi(stubClient(request));

    await api.deleteAccount();

    expect(request).toHaveBeenCalledWith('/users/me', {
      method: 'DELETE',
      statusCodes: { 409: 'account_delete_conflict' },
    });
  });
});
