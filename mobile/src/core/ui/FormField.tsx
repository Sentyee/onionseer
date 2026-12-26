import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { TextInput, type TextInputProps } from 'react-native-paper';

import { AppText } from '@/src/core/ui/AppText';
import { useAppTheme } from '@/src/core/ui/theme';
import { radii, spacing } from '@/src/core/ui/tokens';

export interface FormFieldProps extends Omit<TextInputProps, 'mode' | 'label' | 'error'> {
  label: string;
  errorText?: string | null;
  helperText?: string | null;
  testID?: string;
  errorTestID?: string;
  helperTestID?: string;
  containerStyle?: StyleProp<ViewStyle>;
}

/** Campo de formulario con label encima, borde redondeado y error/ayuda debajo. */
export function FormField({
  label,
  errorText,
  helperText,
  testID,
  errorTestID,
  helperTestID,
  containerStyle,
  style,
  outlineStyle,
  contentStyle,
  ...rest
}: FormFieldProps) {
  const theme = useAppTheme();
  const hasError = Boolean(errorText);

  return (
    <View style={[styles.container, containerStyle]}>
      <AppText variant="fieldLabel" color={theme.tokens.textMuted} style={styles.label}>
        {label}
      </AppText>
      <TextInput
        {...rest}
        testID={testID}
        mode="outlined"
        error={hasError}
        textColor={theme.tokens.text}
        placeholderTextColor={theme.tokens.textMuted}
        accessibilityLabel={rest.accessibilityLabel ?? label}
        style={[styles.input, { backgroundColor: theme.tokens.surface }, style]}
        outlineStyle={[styles.outline, outlineStyle]}
        contentStyle={[styles.content, contentStyle]}
      />
      {errorText ? (
        <AppText
          variant="bodySecondary"
          color={theme.tokens.dangerText}
          testID={errorTestID}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={styles.helper}
        >
          {errorText}
        </AppText>
      ) : helperText ? (
        <AppText
          variant="bodySecondary"
          color={theme.tokens.textMuted}
          testID={helperTestID}
          style={styles.helper}
        >
          {helperText}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.xxs },
  label: { marginBottom: 0 },
  input: { borderRadius: radii.input },
  outline: { borderRadius: radii.input },
  content: { minHeight: 48 },
  helper: { marginTop: 2 },
});
