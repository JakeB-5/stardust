// useTheme hook for @stardust/ui
import { useThemeContext } from './provider.js';
import type { Theme } from './theme.js';
import type { ColorMode } from './provider.js';

export interface UseThemeReturn {
  theme: Theme;
  colorMode: ColorMode;
  setColorMode: (mode: ColorMode) => void;
  toggleColorMode: () => void;
  isDark: boolean;
}

/**
 * Hook to access the current theme and color mode controls.
 * Must be used inside a ThemeProvider.
 */
export function useTheme(): UseThemeReturn {
  return useThemeContext();
}
