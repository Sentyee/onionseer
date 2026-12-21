import { Redirect, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Surface, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';

import { ScreenContainer } from '@/src/core/ui/ScreenContainer';
import { useSessionStore } from '@/src/features/auth/data/sessionStore';
import { listCachedHouseholds } from '@/src/features/household/data/householdRepository';
import { getAppDatabase } from '@/src/services';

export default function HomeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const activeHouseholdId = useSessionStore((state) => state.activeHouseholdId);
  const logout = useSessionStore((state) => state.logout);
  const [loggingOut, setLoggingOut] = useState(false);

  const household = useMemo(() => {
    if (!activeHouseholdId) {
      return null;
    }
    return (
      listCachedHouseholds(getAppDatabase()).find((item) => item.id === activeHouseholdId) ?? null
    );
  }, [activeHouseholdId]);

  if (!activeHouseholdId || !household) {
    return <Redirect href="/households" />;
  }

  const onLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
    } catch {
      // La sesión local se limpia aunque falle la revocación en el servidor.
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <ScreenContainer>
      <View style={styles.header}>
        <Text variant="labelLarge">{t('home.title')}</Text>
        <Text variant="headlineMedium" testID="home-household-name">
          {household.name}
        </Text>
        <Text variant="bodySmall" style={styles.subtitle}>
          {household.role === 'ADMIN' ? t('households.roleAdmin') : t('households.roleMember')}
        </Text>
      </View>

      <Surface elevation={1} style={styles.card}>
        <Text variant="titleMedium">{t('home.provisionalTitle')}</Text>
        <Text variant="bodyMedium" style={styles.subtitle}>
          {t('home.provisionalBody')}
        </Text>
      </Surface>

      <Button
        testID="home-change-household"
        mode="contained"
        onPress={() => router.push('/households')}
        disabled={loggingOut}
      >
        {t('home.changeHousehold')}
      </Button>

      <Button
        testID="home-logout"
        mode="outlined"
        onPress={() => void onLogout()}
        loading={loggingOut}
        disabled={loggingOut}
      >
        {loggingOut ? t('home.loggingOut') : t('home.logout')}
      </Button>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: { gap: 6 },
  subtitle: { opacity: 0.75 },
  card: { padding: 20, borderRadius: 16, gap: 8 },
});
