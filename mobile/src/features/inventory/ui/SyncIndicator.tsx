import { StyleSheet } from 'react-native';
import { Surface, Text, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';

interface SyncIndicatorProps {
  pendingCount: number;
  isOnline: boolean;
}

/**
 * Indicador provisional de sincronización de 2c basado solo en SQLite y
 * conectividad. En 2d se sustituirá por el estado real del motor de sync.
 */
export function SyncIndicator({ pendingCount, isOnline }: SyncIndicatorProps) {
  const { t } = useTranslation();
  const theme = useTheme();

  let text: string;
  if (!isOnline) {
    if (pendingCount === 0) {
      text = t('inventory.sync.offline');
    } else if (pendingCount === 1) {
      text = t('inventory.sync.offlinePendingOne');
    } else {
      text = t('inventory.sync.offlinePendingMany', { count: pendingCount });
    }
  } else if (pendingCount === 0) {
    text = t('inventory.sync.upToDate');
  } else if (pendingCount === 1) {
    text = t('inventory.sync.pendingOne');
  } else {
    text = t('inventory.sync.pendingMany', { count: pendingCount });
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
