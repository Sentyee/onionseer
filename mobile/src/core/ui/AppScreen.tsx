import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '@/src/core/ui/theme';
import { layout, spacing } from '@/src/core/ui/tokens';

export interface AppScreenProps {
  /** Normalmente un `HeroHeader`; si falta, se respeta el inset superior. */
  header?: ReactNode;
  children: ReactNode;
  /** Fila de acciones principal fijada sobre la navegación inferior. */
  dock?: ReactNode;
  bottomNav?: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  testID?: string;
  contentStyle?: StyleProp<ViewStyle>;
}

/** Contenedor base para pantallas con cabecera hero, contenido desplazable y navegación. */
export function AppScreen({
  header,
  children,
  dock,
  bottomNav,
  refreshing,
  onRefresh,
  testID,
  contentStyle,
}: AppScreenProps) {
  const insets = useSafeAreaInsets();
  const theme = useAppTheme();

  return (
    <View style={[styles.root, { backgroundColor: theme.tokens.background }]}>
      {header ?? <View style={{ height: insets.top }} />}
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          testID={testID}
          style={styles.flex}
          contentContainerStyle={[
            styles.content,
            { paddingBottom: (bottomNav ? spacing.md : spacing.xxl) + insets.bottom },
          ]}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            onRefresh ? (
              <RefreshControl
                refreshing={refreshing ?? false}
                onRefresh={onRefresh}
                colors={[theme.tokens.primaryText]}
                tintColor={theme.tokens.primaryText}
              />
            ) : undefined
          }
        >
          <View style={[styles.inner, contentStyle]}>{children}</View>
        </ScrollView>
      </KeyboardAvoidingView>
      {dock ? (
        <View style={[styles.dock, { backgroundColor: theme.tokens.background }]}>{dock}</View>
      ) : null}
      {bottomNav}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  content: {
    flexGrow: 1,
    paddingTop: layout.contentPadding,
    paddingHorizontal: layout.contentPadding,
  },
  inner: {
    width: '100%',
    maxWidth: layout.screenMaxWidth,
    alignSelf: 'center',
    gap: spacing.sm,
  },
  dock: {
    paddingTop: spacing.xs,
    paddingHorizontal: layout.contentPadding,
    paddingBottom: spacing.sm,
  },
});
