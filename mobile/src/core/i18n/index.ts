/* eslint-disable import/no-named-as-default-member -- i18next expone el singleton como default */
import * as Localization from 'expo-localization';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import { en } from './locales/en';
import { es } from './locales/es';

export const SUPPORTED_LANGUAGES = ['es', 'en'] as const;
export type AppLanguage = (typeof SUPPORTED_LANGUAGES)[number];

/** Normaliza cualquier código de idioma a uno de los soportados (fallback: es). */
export function resolveLanguage(languageCode: string | null | undefined): AppLanguage {
  if (!languageCode) {
    return 'es';
  }
  return languageCode.trim().toLowerCase().startsWith('en') ? 'en' : 'es';
}

/** Idioma del dispositivo según expo-localization. */
export function detectDeviceLanguage(): AppLanguage {
  const locales = Localization.getLocales();
  const first = locales[0];
  return resolveLanguage(first?.languageCode ?? first?.languageTag ?? null);
}

export function initializeI18n(language: AppLanguage = detectDeviceLanguage()) {
  if (!i18n.isInitialized) {
    void i18n.use(initReactI18next).init({
      resources: {
        es: { translation: es },
        en: { translation: en },
      },
      lng: language,
      fallbackLng: 'es',
      initAsync: false,
      interpolation: { escapeValue: false },
      returnNull: false,
    });
  }
  return i18n;
}

export function getCurrentLanguage(): AppLanguage {
  return resolveLanguage(i18n.language);
}

/** Cambia el idioma en caliente (usado por tests y por un futuro selector de idioma). */
export function changeLanguage(language: AppLanguage): Promise<unknown> {
  return i18n.changeLanguage(language);
}

export { i18n };
