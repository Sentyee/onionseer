/**
 * Normaliza el nombre de una tienda para la caché local: sin acentos, en
 * minúsculas, sin puntuación y sin sufijos societarios (S.A., S.L., S.A.U.,
 * S.L.U.). Reproduce la regla que aplica el backend en `StoreService`.
 */
export function normalizeStoreName(name: string): string {
  let normalized = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[.,;:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const suffix = /\s+(?:s\s+a(?:\s+u)?|s\s+l(?:\s+u)?)$/;
  let previous: string;
  do {
    previous = normalized;
    normalized = normalized.replace(suffix, '').trim();
  } while (normalized !== previous);
  return normalized;
}
