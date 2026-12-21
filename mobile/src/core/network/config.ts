const DEFAULT_API_URL = 'http://localhost:8080/api/v1';

/**
 * URL base de la API. En Expo las variables EXPO_PUBLIC_* se incrustan en
 * tiempo de empaquetado; en un móvil físico hay que apuntar a la IP de la LAN
 * (ver .env.example), no a localhost.
 */
export function getApiBaseUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL;
  const base = configured && configured.trim().length > 0 ? configured.trim() : DEFAULT_API_URL;
  return base.replace(/\/+$/, '');
}
