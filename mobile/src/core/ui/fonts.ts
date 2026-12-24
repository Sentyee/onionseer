import { useFonts } from 'expo-font';

/** Figtree está bajo SIL OFL 1.1: ver `assets/fonts/Figtree-OFL.txt`. */
export const FIGTREE_FONT_FILES = {
  'Figtree-Regular': require('../../../assets/fonts/Figtree-Regular.ttf'),
  'Figtree-Bold': require('../../../assets/fonts/Figtree-Bold.ttf'),
  'Figtree-ExtraBold': require('../../../assets/fonts/Figtree-ExtraBold.ttf'),
};

export interface AppFontsState {
  loaded: boolean;
  error: Error | null;
}

/** Carga Figtree al arrancar; si falla, la app continúa con la fuente del sistema. */
export function useAppFonts(): AppFontsState {
  const [loaded, error] = useFonts(FIGTREE_FONT_FILES);
  return { loaded, error: error ?? null };
}
