// ThemeProvider context component for @stardust/ui
import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import type { Theme } from './theme.js';
import { defaultTheme } from './default-theme.js';
import { darkTheme } from './dark-theme.js';
import { generateCssVariables } from './css.js';

export type ColorMode = 'light' | 'dark' | 'system';

export interface ThemeContextValue {
  theme: Theme;
  colorMode: ColorMode;
  setColorMode: (mode: ColorMode) => void;
  toggleColorMode: () => void;
  isDark: boolean;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export function useThemeContext(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useThemeContext must be used within a ThemeProvider');
  }
  return ctx;
}

function getSystemPreference(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export interface ThemeProviderProps {
  children: React.ReactNode;
  defaultColorMode?: ColorMode;
  lightTheme?: Theme;
  darkTheme?: Theme;
  /** If true, injects CSS variables into :root */
  injectCssVariables?: boolean;
}

export function ThemeProvider({
  children,
  defaultColorMode = 'light',
  lightTheme = defaultTheme,
  darkTheme: darkThemeOverride = darkTheme,
  injectCssVariables = true,
}: ThemeProviderProps) {
  const [colorMode, setColorModeState] = useState<ColorMode>(defaultColorMode);
  const [systemIsDark, setSystemIsDark] = useState(getSystemPreference);

  // Listen to system preference changes
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemIsDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const isDark =
    colorMode === 'dark' || (colorMode === 'system' && systemIsDark);

  const theme = isDark ? darkThemeOverride : lightTheme;

  // Inject CSS variables into :root
  useEffect(() => {
    if (!injectCssVariables || typeof document === 'undefined') return;
    const vars = generateCssVariables(theme);
    const root = document.documentElement;
    Object.entries(vars).forEach(([key, value]) => {
      root.style.setProperty(key, value);
    });
    root.setAttribute('data-theme', isDark ? 'dark' : 'light');
  }, [theme, isDark, injectCssVariables]);

  const setColorMode = useCallback((mode: ColorMode) => {
    setColorModeState(mode);
  }, []);

  const toggleColorMode = useCallback(() => {
    setColorModeState((prev) => {
      if (prev === 'light') return 'dark';
      if (prev === 'dark') return 'light';
      return systemIsDark ? 'light' : 'dark';
    });
  }, [systemIsDark]);

  return (
    <ThemeContext.Provider
      value={{ theme, colorMode, setColorMode, toggleColorMode, isDark }}
    >
      {children}
    </ThemeContext.Provider>
  );
}
