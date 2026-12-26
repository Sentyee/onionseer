import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { Button, type ButtonProps } from 'react-native-paper';

import { useAppTheme } from '@/src/core/ui/theme';
import { layout, radii } from '@/src/core/ui/tokens';

export type PillButtonVariant =
  'primary' | 'accent' | 'tonal' | 'outline' | 'text' | 'danger' | 'dangerText';

export interface PillButtonProps extends Omit<
  ButtonProps,
  'mode' | 'buttonColor' | 'textColor' | 'style'
> {
  variant?: PillButtonVariant;
  style?: StyleProp<ViewStyle>;
}

/** Botón en píldora de mínimo 48 dp con las variantes de la identidad visual. */
export function PillButton({
  variant = 'primary',
  style,
  contentStyle,
  labelStyle,
  ...rest
}: PillButtonProps) {
  const theme = useAppTheme();

  let mode: ButtonProps['mode'] = 'contained';
  let buttonColor: string | undefined;
  let textColor: string = theme.tokens.onPrimary;

  switch (variant) {
    case 'accent':
      buttonColor = theme.tokens.accent;
      textColor = theme.tokens.onAccent;
      break;
    case 'tonal':
      buttonColor = theme.tokens.primarySoft;
      textColor = theme.tokens.onPrimarySoft;
      break;
    case 'outline':
      mode = 'outlined';
      textColor = theme.tokens.primaryText;
      break;
    case 'text':
      mode = 'text';
      textColor = theme.tokens.primaryText;
      break;
    case 'danger':
      buttonColor = theme.tokens.dangerContainer;
      textColor = theme.tokens.onDangerContainer;
      break;
    case 'dangerText':
      mode = 'text';
      textColor = theme.tokens.dangerText;
      break;
    case 'primary':
    default:
      buttonColor = theme.tokens.primary;
      textColor = theme.tokens.onPrimary;
      break;
  }

  return (
    <Button
      {...rest}
      mode={mode}
      buttonColor={buttonColor}
      textColor={textColor}
      style={[styles.base, style]}
      contentStyle={[styles.content, contentStyle]}
      labelStyle={labelStyle}
    />
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radii.button,
    minHeight: layout.touchTarget,
    justifyContent: 'center',
  },
  content: {
    minHeight: layout.touchTarget,
    justifyContent: 'center',
  },
});
