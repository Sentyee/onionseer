import { darkTheme, darkTokens, getPaperTheme, lightTheme, lightTokens } from '@/src/core/ui/theme';
import { fontFamilies, lightTokens as exportedLightTokens, typography } from '@/src/core/ui/tokens';

function relativeLuminance(hex: string): number {
  const channels = (hex.match(/[0-9a-f]{2}/gi) ?? [])
    .slice(0, 3)
    .map((value) => parseInt(value, 16) / 255)
    .map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrastRatio(foreground: string, background: string): number {
  const first = relativeLuminance(foreground);
  const second = relativeLuminance(background);
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

const CONTRAST_PAIRS: Array<[string, string]> = [
  ['text', 'background'],
  ['text', 'surface'],
  ['textMuted', 'background'],
  ['textMuted', 'surface'],
  ['textMuted', 'primarySoft'],
  ['primaryText', 'background'],
  ['primaryText', 'surface'],
  ['primaryText', 'primarySoft'],
  ['onPrimary', 'primary'],
  ['headerSubtitle', 'primary'],
  ['onPrimarySoft', 'primarySoft'],
  ['onAccent', 'accent'],
  ['onAccentSoft', 'accentSoft'],
  ['onWarningSoft', 'warningSoft'],
  ['onSuccessSoft', 'successSoft'],
  ['onDangerContainer', 'dangerContainer'],
  ['dangerText', 'surface'],
  ['dangerText', 'background'],
];

const UI_CONTRAST_PAIRS: Array<[string, string]> = [
  ['outline', 'surface'],
  ['outline', 'background'],
  ['checkOutline', 'surface'],
];

describe('tokens y tema', () => {
  it('re-exporta los tokens claros y mantiene los valores del documento de estilo', () => {
    expect(lightTheme.tokens).toBe(lightTokens);
    expect(darkTheme.tokens).toBe(darkTokens);
    expect(exportedLightTokens).toBe(lightTokens);
    expect(lightTokens.background).toBe('#F4F7EF');
    expect(lightTokens.primary).toBe('#1F5C3A');
    expect(lightTokens.primaryText).toBe('#1F5C3A');
    expect(lightTokens.accent).toBe('#F28A1E');
    expect(lightTokens.outline).toBe('#748C79');
    expect(darkTokens.background).toBe('#0F1712');
    expect(darkTokens.surface).toBe('#1A261E');
    expect(darkTokens.primary).toBe('#1E5034');
    expect(darkTokens.primaryText).toBe('#B5E3B9');
    expect(darkTokens.dangerText).toBe('#FFB4A2');
  });

  it('usa Figtree en la escala de Paper con pesos 400/700/800', () => {
    expect(fontFamilies).toEqual({
      regular: 'Figtree-Regular',
      bold: 'Figtree-Bold',
      extraBold: 'Figtree-ExtraBold',
    });
    expect(lightTheme.fonts.headlineMedium.fontFamily).toBe('Figtree-ExtraBold');
    expect(lightTheme.fonts.headlineMedium.fontSize).toBe(typography.screenTitle.fontSize);
    expect(lightTheme.fonts.titleMedium.fontFamily).toBe('Figtree-Bold');
    expect(lightTheme.fonts.bodyLarge.fontFamily).toBe('Figtree-Regular');
    expect(lightTheme.fonts.labelLarge.fontFamily).toBe('Figtree-ExtraBold');
    expect(lightTheme.fonts.labelLarge.fontSize).toBe(15);
    expect(lightTheme.fonts.bodyMedium.fontFamily).toBe('Figtree-Regular');
    expect(darkTheme.fonts.bodySmall.fontFamily).toBe('Figtree-Regular');
    expect(lightTheme.fonts.labelLarge.fontWeight).toBe('normal');
  });

  it('mapea los colores MD3 de Paper a los tokens propios', () => {
    expect(lightTheme.colors.primary).toBe('#1F5C3A');
    expect(lightTheme.colors.onPrimary).toBe('#FFFFFF');
    expect(lightTheme.colors.background).toBe('#F4F7EF');
    expect(lightTheme.colors.surface).toBe('#FFFFFF');
    expect(lightTheme.colors.primaryContainer).toBe('#E2EBDD');
    expect(lightTheme.colors.onPrimaryContainer).toBe('#17261D');
    expect(lightTheme.colors.secondaryContainer).toBe('#E2EBDD');
    expect(lightTheme.colors.outline).toBe('#748C79');
    expect(lightTheme.colors.error).toBe('#B93815');
    expect(lightTheme.colors.onError).toBe('#FFFFFF');
    expect(lightTheme.colors.elevation.level1).toBe('#FFFFFF');
    expect(lightTheme.dark).toBe(false);

    expect(darkTheme.colors.primary).toBe('#B5E3B9');
    expect(darkTheme.colors.onPrimary).toBe('#17261D');
    expect(darkTheme.colors.background).toBe('#0F1712');
    expect(darkTheme.colors.surface).toBe('#1A261E');
    expect(darkTheme.colors.outline).toBe('#5C7563');
    expect(darkTheme.colors.error).toBe('#FFB4A2');
    expect(darkTheme.colors.onError).toBe('#17261D');
    expect(darkTheme.colors.elevation.level1).toBe('#1A261E');
    expect(darkTheme.dark).toBe(true);
  });

  it('elige tema claro u oscuro según el esquema del sistema', () => {
    expect(getPaperTheme('dark')).toBe(darkTheme);
    expect(getPaperTheme('light')).toBe(lightTheme);
    expect(getPaperTheme(null)).toBe(lightTheme);
    expect(getPaperTheme(undefined)).toBe(lightTheme);
  });

  it.each([
    ['claro', lightTokens],
    ['oscuro', darkTokens],
  ])('mantiene contraste AA en los pares de texto y badges (%s)', (_, tokens) => {
    for (const [foreground, background] of CONTRAST_PAIRS) {
      const ratio = contrastRatio(
        tokens[foreground as keyof typeof tokens],
        tokens[background as keyof typeof tokens],
      );
      expect({ foreground, background, ratio }).toEqual(
        expect.objectContaining({ ratio: expect.any(Number) }),
      );
      expect(ratio).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each([
    ['claro', lightTokens],
    ['oscuro', darkTokens],
  ])('mantiene contraste 3:1 en bordes y controles (%s)', (_, tokens) => {
    for (const [foreground, background] of UI_CONTRAST_PAIRS) {
      const ratio = contrastRatio(
        tokens[foreground as keyof typeof tokens],
        tokens[background as keyof typeof tokens],
      );
      expect({ foreground, background, ratio }).toEqual(
        expect.objectContaining({ ratio: expect.any(Number) }),
      );
      expect(ratio).toBeGreaterThanOrEqual(3);
    }
  });
});
