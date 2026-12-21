import { StyleSheet } from 'react-native';
import { Surface, Text, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';

import type { SyncIndicatorStatus } from '@/src/features/inventory/data/sync/syncStateStore';

interface SyncIndicatorProps {
  status: SyncIndicatorStatus;
  pendingCount: number;
}

/** Indicador del estado real del motor de sincronización y de SQLite. */
export function SyncIndicator({ status, pendingCount }: SyncIndicatorProps) {
  const { t } = useTranslation();
  const theme = useTheme();

  let text: string;
  if (status === 'offline') {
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
    text = t('inventory.sync.error');
  } else if (status === 'pending') {
    text =
      pendingCount === 1
        ? t('inventory.sync.pendingOne')
        : t('inventory.sync.pendingMany', { count: pendingCount });
  } else {
    text = t('inventory.sync.upToDate');
  }

  return (
    <Surface
      elevation={0}
      style={[styles.badge, { backgroundColor: theme.colors.secondaryContainer }]}
    >
      <Text variant="labelMedium" testID="sync-indicator">
        {text}
      </Text>
    </Surface>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
});
