import { IconButton, type IconButtonProps } from 'react-native-paper';

import { layout } from '@/src/core/ui/tokens';

/**
 * Botón de icono de Paper con objetivo táctil mínimo de 48 dp. Mantiene el
 * testID en el mismo elemento interactivo que Paper (`TouchableRipple`) y
 * reenvía cualquier etiqueta de accesibilidad.
 */
export function AppIconButton({ style, ...rest }: IconButtonProps) {
  return (
    <IconButton
      {...rest}
      style={[
        {
          width: layout.touchTarget,
          height: layout.touchTarget,
          borderRadius: layout.touchTarget / 2,
        },
        style,
      ]}
    />
  );
}
