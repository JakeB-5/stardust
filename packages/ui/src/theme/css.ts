// CSS-in-JS utility and CSS variable generation for @stardust/ui
import type { Theme } from './theme.js';

/** Flat record of CSS variable name → value */
export type CssVariables = Record<string, string>;

/**
 * Recursively flattens a nested object into CSS variable names.
 * e.g. { colors: { semantic: { primary: '#fff' } } } → { '--sd-colors-semantic-primary': '#fff' }
 */
function flattenToCssVars(
  obj: Record<string, unknown>,
  prefix: string,
  result: CssVariables = {}
): CssVariables {
  for (const [key, value] of Object.entries(obj)) {
    const varName = `${prefix}-${key}`;
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      flattenToCssVars(value as Record<string, unknown>, varName, result);
    } else {
      result[varName] = String(value);
    }
  }
  return result;
}

/**
 * Generates a flat map of CSS custom properties from a theme object.
 * All variables are prefixed with --sd- (stardust).
 */
export function generateCssVariables(theme: Theme): CssVariables {
  const { name: _name, ...rest } = theme;
  return flattenToCssVars(rest as Record<string, unknown>, '--sd');
}

/** CSS style object (React CSSProperties-compatible) */
export type StyleObject = Record<string, string | number>;

export interface CssResult {
  /** Inline style object to spread onto element */
  style: StyleObject;
  /** CSS class string (currently empty – for future class-based approach) */
  className: string;
}

/**
 * CSS-in-JS utility: accepts a style object and returns a { style, className } result.
 * This is a lightweight runtime approach – styles are applied inline.
 *
 * Usage:
 *   const { style } = css({ color: 'red', fontSize: '14px' });
 *   <div style={style} />
 */
export function css(styles: StyleObject): CssResult {
  return {
    style: styles,
    className: '',
  };
}

/**
 * Merges multiple style objects into one.
 */
export function mergeStyles(...styles: (StyleObject | undefined | null | false)[]): StyleObject {
  const result: StyleObject = {};
  for (const s of styles) {
    if (s) Object.assign(result, s);
  }
  return result;
}

/**
 * Returns a CSS variable reference string for use in style props.
 * e.g. cssVar('colors-semantic-primary') → 'var(--sd-colors-semantic-primary)'
 */
export function cssVar(name: string): string {
  return `var(--sd-${name})`;
}
