/**
 * @stardust/cli - ANSI Color Utilities
 *
 * Provides color and style functions using raw ANSI escape codes.
 * No external dependencies (no chalk).
 * Respects NO_COLOR env var, FORCE_COLOR env var, and TTY detection.
 */

// ---------------------------------------------------------------------------
// Color support detection
// ---------------------------------------------------------------------------

/**
 * Determine whether ANSI color output should be enabled.
 *
 * Priority:
 *  1. FORCE_COLOR=0 or NO_COLOR set → disable
 *  2. FORCE_COLOR=1/2/3 or FORCE_COLOR="" (truthy) → enable
 *  3. stdout is a TTY → enable
 *  4. Otherwise → disable
 */
function detectColorSupport(): boolean {
  // Explicit disable
  if (process.env['NO_COLOR'] !== undefined) return false;
  if (process.env['FORCE_COLOR'] === '0') return false;

  // Explicit enable
  if (process.env['FORCE_COLOR'] !== undefined) return true;

  // TTY detection
  if (process.stdout && process.stdout.isTTY) return true;

  return false;
}

/** Whether colors are currently enabled. Can be overridden at runtime. */
let colorEnabled = detectColorSupport();

/** Enable or disable colors programmatically. */
export function setColorEnabled(enabled: boolean): void {
  colorEnabled = enabled;
}

/** Whether colors are currently enabled. */
export function isColorEnabled(): boolean {
  return colorEnabled;
}

// ---------------------------------------------------------------------------
// ANSI escape code builder
// ---------------------------------------------------------------------------

/** Build an ANSI escape sequence: ESC [ <open> m ... ESC [ <close> m */
function ansi(open: number, close: number): (text: string) => string {
  return (text: string): string => {
    if (!colorEnabled) return text;
    return `\x1b[${open}m${text}\x1b[${close}m`;
  };
}

// ---------------------------------------------------------------------------
// Style functions
// ---------------------------------------------------------------------------

/** Make text bold */
export const bold = ansi(1, 22);

/** Make text dim */
export const dim = ansi(2, 22);

/** Make text italic */
export const italic = ansi(3, 23);

/** Underline text */
export const underline = ansi(4, 24);

/** Strike-through text */
export const strikethrough = ansi(9, 29);

/** Invert foreground and background colors */
export const inverse = ansi(7, 27);

// ---------------------------------------------------------------------------
// Foreground color functions
// ---------------------------------------------------------------------------

/** Red text */
export const red = ansi(31, 39);

/** Green text */
export const green = ansi(32, 39);

/** Yellow text */
export const yellow = ansi(33, 39);

/** Blue text */
export const blue = ansi(34, 39);

/** Magenta text */
export const magenta = ansi(35, 39);

/** Cyan text */
export const cyan = ansi(36, 39);

/** White text */
export const white = ansi(37, 39);

/** Gray / bright-black text */
export const gray = ansi(90, 39);

/** Bright red text */
export const brightRed = ansi(91, 39);

/** Bright green text */
export const brightGreen = ansi(92, 39);

/** Bright yellow text */
export const brightYellow = ansi(93, 39);

/** Bright blue text */
export const brightBlue = ansi(94, 39);

/** Bright magenta text */
export const brightMagenta = ansi(95, 39);

/** Bright cyan text */
export const brightCyan = ansi(96, 39);

/** Bright white text */
export const brightWhite = ansi(97, 39);

// ---------------------------------------------------------------------------
// Background color functions
// ---------------------------------------------------------------------------

/** Red background */
export const bgRed = ansi(41, 49);

/** Green background */
export const bgGreen = ansi(42, 49);

/** Yellow background */
export const bgYellow = ansi(43, 49);

/** Blue background */
export const bgBlue = ansi(44, 49);

/** Magenta background */
export const bgMagenta = ansi(45, 49);

/** Cyan background */
export const bgCyan = ansi(46, 49);

/** White background */
export const bgWhite = ansi(47, 49);

/** Gray background */
export const bgGray = ansi(100, 49);

// ---------------------------------------------------------------------------
// Composite helpers
// ---------------------------------------------------------------------------

/** Bold + red – useful for errors */
export function redBold(text: string): string {
  return bold(red(text));
}

/** Bold + green – useful for success messages */
export function greenBold(text: string): string {
  return bold(green(text));
}

/** Bold + yellow – useful for warnings */
export function yellowBold(text: string): string {
  return bold(yellow(text));
}

/** Bold + cyan – useful for info messages */
export function cyanBold(text: string): string {
  return bold(cyan(text));
}

// ---------------------------------------------------------------------------
// Utility functions
// ---------------------------------------------------------------------------

/** ANSI escape code pattern */
const ANSI_PATTERN = /\x1b\[[0-9;]*m/g;

/**
 * Strip all ANSI escape codes from a string.
 * Useful for measuring visual length or writing to files.
 */
export function stripColors(text: string): string {
  return text.replace(ANSI_PATTERN, '');
}

/**
 * Measure the visible (non-ANSI) length of a string.
 */
export function visibleLength(text: string): number {
  return stripColors(text).length;
}

/**
 * Pad a string to a given visible length (stripping ANSI before measuring).
 * The padding is always plain spaces, added after the text.
 */
export function padEnd(text: string, length: number, padChar = ' '): string {
  const visible = visibleLength(text);
  if (visible >= length) return text;
  return text + padChar.repeat(length - visible);
}

/**
 * Pad a string to a given visible length on the left.
 */
export function padStart(text: string, length: number, padChar = ' '): string {
  const visible = visibleLength(text);
  if (visible >= length) return text;
  return padChar.repeat(length - visible) + text;
}

// ---------------------------------------------------------------------------
// Named color palette object (convenience)
// ---------------------------------------------------------------------------

export const colors = {
  // Styles
  bold,
  dim,
  italic,
  underline,
  strikethrough,
  inverse,
  // Foreground
  red,
  green,
  yellow,
  blue,
  magenta,
  cyan,
  white,
  gray,
  brightRed,
  brightGreen,
  brightYellow,
  brightBlue,
  brightMagenta,
  brightCyan,
  brightWhite,
  // Background
  bgRed,
  bgGreen,
  bgYellow,
  bgBlue,
  bgMagenta,
  bgCyan,
  bgWhite,
  bgGray,
  // Composites
  redBold,
  greenBold,
  yellowBold,
  cyanBold,
  // Utilities
  stripColors,
  visibleLength,
  padEnd,
  padStart,
  isEnabled: isColorEnabled,
  setEnabled: setColorEnabled,
} as const;
