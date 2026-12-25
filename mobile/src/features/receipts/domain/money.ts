/**
 * Utilidades de dinero para tickets. Los importes viven en céntimos enteros
 * (máximo 8 enteros y 2 decimales, igual que el backend) para evitar errores
 * de coma flotante; solo se convierten a texto en los bordes del formulario/API.
 */

export const MAX_MONEY_CENTS = 9_999_999_999; // 99_999_999,99 €
const MONEY_TEXT_PATTERN = /^(\d{1,8})(?:[.,](\d{0,2}))?$/;

/** Convierte texto de formulario ("1,40", "6.8", "2") a céntimos; null si no es válido. */
export function parseMoneyTextToCents(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }
  const match = MONEY_TEXT_PATTERN.exec(trimmed);
  if (!match) {
    return null;
  }
  const whole = Number(match[1]);
  const fraction = (match[2] ?? '').padEnd(2, '0');
  const cents = whole * 100 + Number(fraction);
  return Number.isSafeInteger(cents) && cents >= 0 && cents <= MAX_MONEY_CENTS ? cents : null;
}

/** Convierte un decimal de la API (número o string, o null) a céntimos. */
export function parseApiMoneyToCents(value: unknown): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) {
      throw new Error('Importe inválido en respuesta de API');
    }
    const text = String(value);
    const parsed = parseMoneyTextToCents(text);
    if (parsed === null) {
      throw new Error('Importe inválido en respuesta de API');
    }
    return parsed;
  }
  if (typeof value === 'string') {
    const parsed = parseMoneyTextToCents(value);
    if (parsed === null) {
      throw new Error('Importe inválido en respuesta de API');
    }
    return parsed;
  }
  throw new Error('Importe inválido en respuesta de API');
}

/** Formatea céntimos como decimal con dos posiciones ("1.40"), válido para la API. */
export function centsToPlainDecimal(cents: number): string {
  const negative = cents < 0;
  const absolute = Math.abs(Math.trunc(cents));
  const whole = Math.floor(absolute / 100);
  const fraction = String(absolute % 100).padStart(2, '0');
  return `${negative ? '-' : ''}${whole}.${fraction}`;
}

/** Texto de importe para la UI (coma decimal en español, punto en inglés). */
export function formatCents(cents: number, language: string): string {
  const plain = centsToPlainDecimal(cents);
  return language.startsWith('en') ? plain : plain.replace('.', ',');
}
