import type { TFunction } from 'i18next';

import type { ExpiryStatus } from '@/src/features/inventory/domain/expiry/expiry';
import type { ExpirySource } from '@/src/features/inventory/domain/types';

/** Texto localizado de la marca visual de caducidad (la lógica sale del dominio). */
export function expiryBadgeText(t: TFunction, status: ExpiryStatus): string | null {
  switch (status.kind) {
    case 'none':
      return null;
    case 'today':
      return t('inventory.expiry.today');
    case 'in_days':
      return status.days === 1
        ? t('inventory.expiry.inOneDay')
        : t('inventory.expiry.inDays', { days: status.days });
    case 'expired':
      return status.daysPast === 1
        ? t('inventory.expiry.expiredOneDay')
        : t('inventory.expiry.expiredDays', { days: status.daysPast });
  }
}

export function expirySourceLabelKey(source: ExpirySource): string {
  return `inventory.item.expirySource.${source}`;
}
