import {
  changeLanguage,
  getCurrentLanguage,
  i18n,
  initializeI18n,
  resolveLanguage,
} from '@/src/core/i18n';
import { en } from '@/src/core/i18n/locales/en';
import { es } from '@/src/core/i18n/locales/es';
import type { ApiErrorCode } from '@/src/core/network/apiError';

function flattenKeys(value: unknown, prefix = ''): string[] {
  if (typeof value !== 'object' || value === null) {
    return [prefix];
  }
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    flattenKeys(child, prefix ? `${prefix}.${key}` : key),
  );
}

function flattenValues(value: unknown): string[] {
  if (typeof value === 'string') {
    return [value];
  }
  if (typeof value !== 'object' || value === null) {
    return [];
  }
  return Object.values(value as Record<string, unknown>).flatMap(flattenValues);
}

describe('i18n', () => {
  beforeAll(() => {
    initializeI18n('es');
  });

  it('es y en tienen exactamente las mismas claves y ninguna vacía', () => {
    const esKeys = flattenKeys(es).sort();
    const enKeys = flattenKeys(en).sort();
    expect(enKeys).toEqual(esKeys);
    expect(esKeys.length).toBeGreaterThan(0);

    const enTextValues = flattenValues(en);
    const esTextValues = flattenValues(es);
    expect([...esTextValues, ...enTextValues].every((text) => text.trim().length > 0)).toBe(true);
  });

  it('todos los códigos de ApiError tienen traducción en ambos idiomas', () => {
    const codes: ApiErrorCode[] = [
      'invalid_credentials',
      'duplicate_email',
      'invalid_invitation',
      'already_member',
      'invalid_cursor',
      'validation',
      'not_found',
      'forbidden',
      'session_expired',
      'network',
      'timeout',
      'server',
      'unknown',
      'receipt_text_mismatch',
      'receipt_immutable',
      'rate_limited',
      'invalid_password_reset',
      'account_delete_conflict',
    ];
    for (const code of codes) {
      expect(typeof es.errors[code]).toBe('string');
      expect(typeof en.errors[code]).toBe('string');
    }
  });

  it('resolveLanguage normaliza códigos y cae a español', () => {
    expect(resolveLanguage('es-ES')).toBe('es');
    expect(resolveLanguage('en-US')).toBe('en');
    expect(resolveLanguage('EN')).toBe('en');
    expect(resolveLanguage('fr-FR')).toBe('es');
    expect(resolveLanguage(null)).toBe('es');
    expect(resolveLanguage(undefined)).toBe('es');
  });

  it('cambia de idioma en caliente', async () => {
    initializeI18n('es');
    expect(i18n.t('auth.loginButton')).toBe('Entrar');
    await changeLanguage('en');
    expect(getCurrentLanguage()).toBe('en');
    expect(i18n.t('auth.loginButton')).toBe('Sign in');
    await changeLanguage('es');
    expect(i18n.t('auth.loginButton')).toBe('Entrar');
  });
});
