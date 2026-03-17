// Theme type definitions for @stardust/ui

export interface ColorScale {
  50: string;
  100: string;
  200: string;
  300: string;
  400: string;
  500: string;
  600: string;
  700: string;
  800: string;
  900: string;
  950: string;
}

export interface SemanticColors {
  primary: string;
  primaryHover: string;
  primaryActive: string;
  primaryForeground: string;
  secondary: string;
  secondaryHover: string;
  secondaryActive: string;
  secondaryForeground: string;
  background: string;
  surface: string;
  surfaceHover: string;
  border: string;
  borderFocus: string;
  text: string;
  textMuted: string;
  textDisabled: string;
  error: string;
  errorForeground: string;
  errorSubtle: string;
  warning: string;
  warningForeground: string;
  warningSubtle: string;
  success: string;
  successForeground: string;
  successSubtle: string;
  info: string;
  infoForeground: string;
  infoSubtle: string;
  danger: string;
  dangerHover: string;
  dangerForeground: string;
  overlay: string;
}

export interface ThemeColors {
  gray: ColorScale;
  blue: ColorScale;
  red: ColorScale;
  green: ColorScale;
  yellow: ColorScale;
  purple: ColorScale;
  orange: ColorScale;
  semantic: SemanticColors;
}

export interface SpacingScale {
  0: string;
  1: string;
  2: string;
  3: string;
  4: string;
  5: string;
  6: string;
  8: string;
  10: string;
  12: string;
  16: string;
  20: string;
  24: string;
  32: string;
  40: string;
  48: string;
  64: string;
}

export interface TypographyFontSize {
  xs: string;
  sm: string;
  base: string;
  lg: string;
  xl: string;
  '2xl': string;
  '3xl': string;
  '4xl': string;
  '5xl': string;
}

export interface TypographyFontWeight {
  thin: number;
  light: number;
  normal: number;
  medium: number;
  semibold: number;
  bold: number;
  extrabold: number;
}

export interface TypographyLineHeight {
  none: string;
  tight: string;
  snug: string;
  normal: string;
  relaxed: string;
  loose: string;
}

export interface TypographyLetterSpacing {
  tighter: string;
  tight: string;
  normal: string;
  wide: string;
  wider: string;
  widest: string;
}

export interface ThemeTypography {
  fontFamily: {
    sans: string;
    mono: string;
    serif: string;
  };
  fontSize: TypographyFontSize;
  fontWeight: TypographyFontWeight;
  lineHeight: TypographyLineHeight;
  letterSpacing: TypographyLetterSpacing;
}

export interface ThemeBorders {
  radius: {
    none: string;
    sm: string;
    base: string;
    md: string;
    lg: string;
    xl: string;
    '2xl': string;
    full: string;
  };
  width: {
    0: string;
    1: string;
    2: string;
    4: string;
    8: string;
  };
}

export interface ThemeShadows {
  none: string;
  sm: string;
  base: string;
  md: string;
  lg: string;
  xl: string;
  '2xl': string;
  inner: string;
}

export interface ThemeBreakpoints {
  sm: string;
  md: string;
  lg: string;
  xl: string;
  '2xl': string;
}

export interface ThemeZIndex {
  hide: number;
  base: number;
  dropdown: number;
  sticky: number;
  overlay: number;
  modal: number;
  popover: number;
  toast: number;
  tooltip: number;
}

export interface ThemeTransitions {
  duration: {
    fast: string;
    normal: string;
    slow: string;
  };
  easing: {
    linear: string;
    in: string;
    out: string;
    inOut: string;
  };
}

export interface Theme {
  name: string;
  colors: ThemeColors;
  spacing: SpacingScale;
  typography: ThemeTypography;
  borders: ThemeBorders;
  shadows: ThemeShadows;
  breakpoints: ThemeBreakpoints;
  zIndex: ThemeZIndex;
  transitions: ThemeTransitions;
}
