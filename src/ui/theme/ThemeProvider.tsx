/**
 * Theme: brand palette + light/dark from the system setting.
 * Android maps the palette into a Material 3 (react-native-paper MD3) theme.
 * iOS uses HIG grouped-list surfaces built from the same palette.
 */
import React, { createContext, useContext, useMemo } from 'react';
import { useColorScheme } from 'react-native';
import { IOS } from '../platform';
import { MD3DarkTheme, MD3LightTheme, PaperProvider, type MD3Theme } from 'react-native-paper';
import { ACTIVE_PALETTE, Palette } from './palettes';

export interface AppTheme {
  dark: boolean;
  c: Palette & { screenBg: string; cardBg: string; separator: string };
}

const ThemeCtx = createContext<AppTheme | null>(null);

export function buildTheme(dark: boolean): AppTheme {
  const p = dark ? ACTIVE_PALETTE.dark : ACTIVE_PALETTE.light;
  const ios = IOS;
  return {
    dark,
    c: {
      ...p,
      screenBg: ios ? (dark ? p.bg : p.surface) : p.bg,
      cardBg: ios ? (dark ? p.surface : p.bg) : p.surface,
      separator: p.outline,
    },
  };
}

export function paperTheme(t: AppTheme): MD3Theme {
  const base = t.dark ? MD3DarkTheme : MD3LightTheme;
  const c = t.c;
  return {
    ...base,
    roundness: 3,
    colors: {
      ...base.colors,
      primary: c.primary,
      onPrimary: c.onPrimary,
      primaryContainer: c.primaryContainer,
      onPrimaryContainer: c.onPrimaryContainer,
      secondaryContainer: c.primaryContainer,
      onSecondaryContainer: c.onPrimaryContainer,
      background: c.bg,
      surface: c.bg,
      onSurface: c.ink,
      surfaceVariant: c.surface,
      onSurfaceVariant: c.muted,
      outline: c.outline,
      outlineVariant: c.outline,
      error: c.danger,
      elevation: { ...base.colors.elevation, level0: 'transparent', level1: c.surface, level2: c.surface, level3: c.surface },
    },
  };
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const scheme = useColorScheme();
  const theme = useMemo(() => buildTheme(scheme === 'dark'), [scheme]);
  const md3 = useMemo(() => paperTheme(theme), [theme]);
  return (
    <ThemeCtx.Provider value={theme}>
      <PaperProvider theme={md3}>{children}</PaperProvider>
    </ThemeCtx.Provider>
  );
}

export function useAppTheme(): AppTheme {
  const t = useContext(ThemeCtx);
  if (!t) throw new Error('useAppTheme must be used inside ThemeProvider');
  return t;
}
