/**
 * @stardust/cli
 *
 * CLI framework for building command-line tools.
 * Re-exports all public APIs.
 */

// Types
export * from './types.js';

// Colors & ANSI utilities
export {
  bold,
  dim,
  italic,
  underline,
  strikethrough,
  inverse,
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
  bgRed,
  bgGreen,
  bgYellow,
  bgBlue,
  bgMagenta,
  bgCyan,
  bgWhite,
  bgGray,
  redBold,
  greenBold,
  yellowBold,
  cyanBold,
  stripColors,
  visibleLength,
  padEnd,
  padStart,
  isColorEnabled,
  setColorEnabled,
  colors,
} from './colors.js';

// Parser
export { ArgParser, ParseError, parseFlags, parseArgv } from './parser.js';
export type { ArgParserOptions } from './parser.js';

// Command
export { Command } from './command.js';

// Help
export { HelpFormatter, formatHelp } from './help.js';
export type { HelpFormatterOptions } from './help.js';

// Output
export { Output, output } from './output.js';
export type { SpinnerHandle } from './output.js';

// Prompt
export { prompt } from './prompt.js';

// Config file
export { loadConfig, mergeConfigs, mergeWithCli } from './config-file.js';

// App
export { CLIApp, ExitError, createApp } from './app.js';
