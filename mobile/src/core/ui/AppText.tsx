import { Text, type TextProps } from 'react-native';

import { typography, type AppTextVariant } from '@/src/core/ui/tokens';
import { useAppTheme } from '@/src/core/ui/theme';

export interface AppTextProps extends TextProps {
  variant?: AppTextVariant;
  color?: string;
}

/** Texto con la escala tipográfica de la identidad visual (Figtree). */
export function AppText({ variant = 'body', color, style, ...rest }: AppTextProps) {
  const theme = useAppTheme();
  return (
    <Text {...rest} style={[typography[variant], { color: color ?? theme.tokens.text }, style]} />
  );
}
