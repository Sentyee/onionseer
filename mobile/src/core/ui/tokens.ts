import type { TextStyle } from 'react-native';

/** Familias registradas con expo-font en `core/ui/fonts.ts`. */
export const fontFamilies = {
  regular: 'Figtree-Regular',
  bold: 'Figtree-Bold',
  extraBold: 'Figtree-ExtraBold',
} as const;

/** Colores semánticos de la identidad visual (ver docs/10-estilo-visual.md). */
export interface AppTokens {
  background: string;
  surface: string;
  text: string;
  textMuted: string;
  primary: string;
  /** Verde legible para texto, iconos y controles sobre fondos/superficies. */
  primaryText: string;
  onPrimary: string;
  primarySoft: string;
  onPrimarySoft: string;
  headerSubtitle: string;
  accent: string;
  onAccent: string;
  accentSoft: string;
  onAccentSoft: string;
  warningSoft: string;
  onWarningSoft: string;
  successSoft: string;
  onSuccessSoft: string;
  dangerContainer: string;
  onDangerContainer: string;
  dangerText: string;
  outline: string;
  checkOutline: string;
  divider: string;
  scrim: string;
  ripple: string;
}

export const lightTokens: AppTokens = {
  background: '#F4F7EF',
  surface: '#FFFFFF',
  text: '#17261D',
  textMuted: '#52645A',
  primary: '#1F5C3A',
  primaryText: '#1F5C3A',
  onPrimary: '#FFFFFF',
  primarySoft: '#E2EBDD',
  onPrimarySoft: '#17261D',
  headerSubtitle: '#D5E8CF',
  accent: '#F28A1E',
  onAccent: '#17261D',
  accentSoft: '#FFE3C2',
  onAccentSoft: '#17261D',
  warningSoft: '#FFE3C2',
  onWarningSoft: '#7A3500',
  successSoft: '#DDEFD6',
  onSuccessSoft: '#1F5C3A',
  dangerContainer: '#B93815',
  onDangerContainer: '#FFFFFF',
  dangerText: '#B93815',
  outline: '#748C79',
  checkOutline: '#1F5C3A',
  divider: '#DCE5D8',
  scrim: 'rgba(23,38,29,0.50)',
  ripple: 'rgba(23,38,29,0.12)',
};

export const darkTokens: AppTokens = {
  background: '#0F1712',
  surface: '#1A261E',
  text: '#E6F0E6',
  textMuted: '#A9BBAE',
  primary: '#1E5034',
  primaryText: '#B5E3B9',
  onPrimary: '#FFFFFF',
  primarySoft: '#26372C',
  onPrimarySoft: '#E6F0E6',
  headerSubtitle: '#D5E8CF',
  accent: '#F28A1E',
  onAccent: '#17261D',
  accentSoft: '#4A2C0E',
  onAccentSoft: '#E6F0E6',
  warningSoft: '#4A2C0E',
  onWarningSoft: '#FFC98A',
  successSoft: '#1F3D2A',
  onSuccessSoft: '#B5E3B9',
  dangerContainer: '#B93815',
  onDangerContainer: '#FFFFFF',
  dangerText: '#FFB4A2',
  outline: '#5C7563',
  checkOutline: '#7FCB9B',
  divider: '#2A3A30',
  scrim: 'rgba(0,0,0,0.60)',
  ripple: 'rgba(230,240,230,0.16)',
};

export const spacing = {
  xxs: 4,
  xs: 8,
  sm: 10,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 36,
} as const;

export const radii = {
  badge: 10,
  input: 14,
  card: 16,
  callout: 20,
  button: 24,
  header: 28,
  iconTile: 36,
  iconTileSmall: 18,
} as const;

export const layout = {
  screenMaxWidth: 480,
  contentPadding: 16,
  rowPaddingVertical: 9,
  rowPaddingHorizontal: 14,
  touchTarget: 48,
} as const;

function textStyle(
  fontFamily: string,
  fontSize: number,
  lineHeight: number,
  fontWeight: TextStyle['fontWeight'] = 'normal',
): TextStyle {
  return { fontFamily, fontSize, lineHeight, fontWeight, letterSpacing: 0 };
}

/** Escala tipográfica del documento de estilo, para `AppText` y componentes nuevos. */
export const typography = {
  wordmark: textStyle(fontFamilies.extraBold, 54, 60),
  screenTitle: textStyle(fontFamilies.extraBold, 30, 36),
  sectionTitle: textStyle(fontFamilies.extraBold, 18, 24),
  subtitle: textStyle(fontFamilies.regular, 14, 20),
  calloutLabel: textStyle(fontFamilies.bold, 14, 20),
  itemTitle: textStyle(fontFamilies.bold, 16, 22),
  body: textStyle(fontFamilies.regular, 16, 24),
  bodySecondary: textStyle(fontFamilies.regular, 13, 18),
  fieldLabel: textStyle(fontFamilies.bold, 13, 18),
  badge: textStyle(fontFamilies.bold, 13, 18),
  button: textStyle(fontFamilies.extraBold, 15, 20),
  nav: textStyle(fontFamilies.bold, 14, 20),
  dataLarge: textStyle(fontFamilies.extraBold, 30, 36),
} satisfies Record<string, TextStyle>;

export type AppTextVariant = keyof typeof typography;
