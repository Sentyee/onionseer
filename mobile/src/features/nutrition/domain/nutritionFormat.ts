import { formatMilliToQuantity } from '@/src/features/inventory/domain/quantity';

/** Utilidades de presentación de fechas civiles y raciones (sin zona del dispositivo). */

function localeFor(language: string): string {
  return language.toLowerCase().startsWith('en') ? 'en-US' : 'es-ES';
}

function civilDate(date: string): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

/** Rango de semana localizado a partir de fechas civiles YYYY-MM-DD. */
export function formatNutritionWeekRange(
  weekStart: string,
  weekEnd: string,
  language: string,
): string {
  const formatter = new Intl.DateTimeFormat(localeFor(language), {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  return `${formatter.format(civilDate(weekStart))} – ${formatter.format(civilDate(weekEnd))}`;
}

/** Día localizado de una fecha civil YYYY-MM-DD (p. ej. "lun, 5 ene"). */
export function formatNutritionDay(date: string, language: string): string {
  const formatter = new Intl.DateTimeFormat(localeFor(language), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  return formatter.format(civilDate(date));
}

/** Raciones con hasta 3 decimales, sin ceros finales (1.667, 2, 0.5). */
export function formatRations(rations: number): string {
  if (!Number.isFinite(rations) || rations <= 0) {
    return '0';
  }
  return formatMilliToQuantity(Math.round(rations * 1000));
}
