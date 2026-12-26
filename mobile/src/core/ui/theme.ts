import { MD3DarkTheme, MD3LightTheme, useTheme, type MD3Theme } from 'react-native-paper';

import {
  darkTokens,
  fontFamilies,
  lightTokens,
  typography,
  type AppTokens,
} from '@/src/core/ui/tokens';

export interface AppTheme extends MD3Theme {
  tokens: AppTokens;
}

type MD3Fonts = MD3Theme['fonts'];
type MD3FontStyle = MD3Theme['fonts']['bodyLarge'];

function makeFont(
  fontFamily: string,
  fontSize: number,
  lineHeight: number,
  letterSpacing = 0,
): MD3FontStyle {
  return {
    fontFamily,
    fontWeight: 'normal',
    fontStyle: 'normal',
    fontSize,
    lineHeight,
    letterSpacing,
  };
}

const regular = fontFamilies.regular;
const bold = fontFamilies.bold;
const extraBold = fontFamilies.extraBold;

/** Escala de Paper con Figtree: títulos/etiquetas en ExtraBold o Bold y cuerpo en Regular. */
const appFonts: MD3Fonts = {
  displayLarge: makeFont(extraBold, 57, 64),
  displayMedium: makeFont(extraBold, 45, 52),
  displaySmall: makeFont(extraBold, 36, 44),
  headlineLarge: makeFont(extraBold, 32, 40),
  headlineMedium: makeFont(
    extraBold,
    typography.screenTitle.fontSize!,
    typography.screenTitle.lineHeight!,
  ),
  headlineSmall: makeFont(extraBold, 24, 30),
  titleLarge: makeFont(bold, 20, 26),
  titleMedium: makeFont(bold, typography.itemTitle.fontSize!, typography.itemTitle.lineHeight!),
  titleSmall: makeFont(bold, 14, 20),
  bodyLarge: makeFont(regular, typography.body.fontSize!, typography.body.lineHeight!),
  bodyMedium: makeFont(regular, 14, 20),
  bodySmall: makeFont(
    regular,
    typography.bodySecondary.fontSize!,
    typography.bodySecondary.lineHeight!,
  ),
  labelLarge: makeFont(extraBold, typography.button.fontSize!, typography.button.lineHeight!),
  labelMedium: makeFont(bold, typography.badge.fontSize!, typography.badge.lineHeight!),
  labelSmall: makeFont(bold, 11, 16),
  default: {
    fontFamily: regular,
    fontWeight: 'normal',
    fontStyle: 'normal',
    letterSpacing: 0,
  },
};

function buildTheme(base: MD3Theme, tokens: AppTokens, isDark: boolean): AppTheme {
  // Paper usa `primary` para controles (Switch, foco de campos, enlaces), no
  // para fondos sólidos: en oscuro debe ser el verde claro legible.
  const paperPrimary = tokens.primaryText;
  const paperOnPrimary = isDark ? '#17261D' : tokens.onPrimary;
  const error = tokens.dangerText;
  const onError = isDark ? '#17261D' : tokens.onDangerContainer;
  const errorContainer = isDark ? '#4A1C12' : '#FADAD3';
  const onErrorContainer = isDark ? '#FFDAD2' : '#5F1A0C';
  const inverseSurface = tokens.text;
  const inverseOnSurface = isDark ? '#17261D' : '#E6F0E6';
  const inversePrimary = isDark ? '#B5E3B9' : '#9CD98F';

  return {
    ...base,
    dark: isDark,
    roundness: 4,
    fonts: appFonts,
    tokens,
    colors: {
      ...base.colors,
      primary: paperPrimary,
      onPrimary: paperOnPrimary,
      primaryContainer: tokens.primarySoft,
      onPrimaryContainer: tokens.onPrimarySoft,
      secondary: tokens.textMuted,
      onSecondary: isDark ? '#17261D' : '#FFFFFF',
      secondaryContainer: tokens.primarySoft,
      onSecondaryContainer: tokens.onPrimarySoft,
      tertiary: tokens.accent,
      onTertiary: tokens.onAccent,
      tertiaryContainer: tokens.accentSoft,
      onTertiaryContainer: tokens.onAccentSoft,
      background: tokens.background,
      onBackground: tokens.text,
      surface: tokens.surface,
      onSurface: tokens.text,
      surfaceVariant: tokens.primarySoft,
      onSurfaceVariant: tokens.textMuted,
      surfaceDisabled: isDark ? 'rgba(230,240,230,0.12)' : 'rgba(23,38,29,0.12)',
      onSurfaceDisabled: isDark ? 'rgba(230,240,230,0.38)' : 'rgba(23,38,29,0.38)',
      error,
      onError,
      errorContainer,
      onErrorContainer,
      outline: tokens.outline,
      outlineVariant: tokens.divider,
      inverseSurface,
      inverseOnSurface,
      inversePrimary,
      shadow: '#000000',
      scrim: tokens.scrim,
      backdrop: tokens.scrim,
      elevation: {
        level0: 'transparent',
        level1: tokens.surface,
        level2: tokens.surface,
        level3: tokens.surface,
        level4: tokens.surface,
        level5: tokens.surface,
      },
    },
  };
}

export const lightTheme: AppTheme = buildTheme(MD3LightTheme, lightTokens, false);
export const darkTheme: AppTheme = buildTheme(MD3DarkTheme, darkTokens, true);

export function getPaperTheme(scheme: 'light' | 'dark' | null | undefined): AppTheme {
  return scheme === 'dark' ? darkTheme : lightTheme;
}

/** Tema con tokens propios; usar dentro de `PaperProvider`. */
export function useAppTheme(): AppTheme {
  return useTheme() as AppTheme;
}

export { lightTokens, darkTokens };
