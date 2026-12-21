import { MD3DarkTheme, MD3LightTheme, type MD3Theme } from 'react-native-paper';

export const lightTheme: MD3Theme = {
  ...MD3LightTheme,
  colors: {
    ...MD3LightTheme.colors,
    primary: '#2E7D32',
    onPrimary: '#FFFFFF',
    primaryContainer: '#B7F1B4',
    onPrimaryContainer: '#002204',
    secondary: '#52634F',
    surface: '#FBFDF6',
  },
};

export const darkTheme: MD3Theme = {
  ...MD3DarkTheme,
  colors: {
    ...MD3DarkTheme.colors,
    primary: '#9CD98F',
    onPrimary: '#00390A',
    primaryContainer: '#15511F',
    onPrimaryContainer: '#B7F1B4',
    secondary: '#B9CCB4',
  },
};

export function getPaperTheme(scheme: 'light' | 'dark' | null | undefined): MD3Theme {
  return scheme === 'dark' ? darkTheme : lightTheme;
}
