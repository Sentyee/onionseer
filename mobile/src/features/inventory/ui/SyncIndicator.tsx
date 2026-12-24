import { useTranslation } from 'react-i18next';

import { Badge, type BadgeTone } from '@/src/core/ui/Badge';
import type { SyncIndicatorStatus } from '@/src/features/inventory/data/sync/syncStateStore';

interface SyncIndicatorProps {
  status: SyncIndicatorStatus;
  pendingCount: number;
}

/** Indicador del estado real del motor de sincronización y de SQLite. */
export function SyncIndicator({ status, pendingCount }: SyncIndicatorProps) {
  const { t } = useTranslation();

  let text: string;
  let tone: BadgeTone = 'neutral';
  if (status === 'offline') {
    tone = 'warning';
    if (pendingCount === 0) {
      text = t('inventory.sync.offline');
    } else if (pendingCount === 1) {
      text = t('inventory.sync.offlinePendingOne');
    } else {
      text = t('inventory.sync.offlinePendingMany', { count: pendingCount });
    }
  } else if (status === 'syncing') {
    text = t('inventory.sync.syncing');
  } else if (status === 'error') {
    tone = 'danger';
    text = t('inventory.sync.error');
  } else if (status === 'pending') {
    text =
      pendingCount === 1
        ? t('inventory.sync.pendingOne')
        : t('inventory.sync.pendingMany', { count: pendingCount });
  } else {
    text = t('inventory.sync.upToDate');
  }

  return <Badge label={text} tone={tone} labelTestID="sync-indicator" />;
}
