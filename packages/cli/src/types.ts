/**
 * @stardust/cli - Shared Types and Interfaces
 */

// ---------------------------------------------------------------------------
// Argument / Option Types
// ---------------------------------------------------------------------------

/** The raw parsed result from the argument parser */
export interface ParsedArgs {
  /** Positional arguments in order */
  positional: string[];
  /** Named options (flags and values) */
  options: Record<string, OptionValue>;
  /** Arguments after -- separator */
  rest: string[];
  /** Unknown options (when collect mode is enabled) */
  unknown: string[];
}

/** Valid option value types */
export type OptionValue = string | boolean | number | string[] | undefined;

/** Configuration for a positional argument */
export interface ArgumentConfig {
  /** Human-readable description */
  description?: string;
  /** Whether the argument is required */
  required?: boolean;
  /** Default value if not provided */
  default?: string;
  /** Whether this is a variadic (rest) argument */
  variadic?: boolean;
}

/** Configuration for a command option (flag) */
export interface OptionConfig {
  /** Human-readable description */
  description?: string;
  /** Whether the option is required */
  required?: boolean;
  /** Default value if not provided */
  default?: OptionValue;
  /** Type of the option value */
  type?: 'string' | 'boolean' | 'number';
  /** Comma-separated list of allowed values */
  choices?: string[];
  /** Whether the option can be specified multiple times */
  multiple?: boolean;
}

/** An option definition with its parsed flags */
export interface OptionDefinition {
  /** Long flag name (e.g. "output") */
  long: string;
  /** Short flag name (e.g. "o") */
  short?: string;
  /** Whether the option takes a value */
  takesValue: boolean;
  /** Full flag string e.g. "--output, -o <file>" */
  flags: string;
  config: OptionConfig;
}

/** An argument definition */
export interface ArgumentDefinition {
  /** Argument name (e.g. "file" or "files...") */
  name: string;
  /** Parsed display name without dots */
  displayName: string;
  config: ArgumentConfig;
}

// ---------------------------------------------------------------------------
// Command Types
// ---------------------------------------------------------------------------

/** Context passed to a command action handler */
export interface CommandContext {
  /** Parsed positional arguments */
  args: Record<string, OptionValue>;
  /** Parsed option values */
  options: Record<string, OptionValue>;
  /** The raw argv */
  argv: string[];
  /** Application name */
  appName: string;
  /** Application version */
  appVersion: string;
  /** Whether verbose mode is on */
  verbose: boolean;
  /** Whether quiet mode is on */
  quiet: boolean;
  /** Whether color is disabled */
  noColor: boolean;
}

/** A command action handler function */
export type ActionHandler = (ctx: CommandContext) => void | Promise<void>;

/** Configuration when registering a command */
export interface CommandConfig {
  /** Human-readable description */
  description?: string;
  /** Action handler */
  action?: ActionHandler;
  /** Alias names for this command */
  aliases?: string[];
}

// ---------------------------------------------------------------------------
// Help Types
// ---------------------------------------------------------------------------

/** A custom help formatter function */
export type HelpFormatterFn = (command: CommandInfo) => string;

/** Serialized command info for help generation */
export interface CommandInfo {
  name: string;
  description: string;
  usage: string;
  arguments: ArgumentDefinition[];
  options: OptionDefinition[];
  subcommands: SubcommandInfo[];
  examples: string[];
  aliases: string[];
}

/** Serialized subcommand info */
export interface SubcommandInfo {
  name: string;
  description: string;
  aliases: string[];
}

// ---------------------------------------------------------------------------
// Prompt Types
// ---------------------------------------------------------------------------

/** Options for text prompt */
export interface TextPromptOptions {
  /** Default value */
  default?: string;
  /** Whether this field is required */
  required?: boolean;
  /** Validation function */
  validate?: (value: string) => string | boolean | undefined;
  /** Placeholder hint shown in brackets */
  placeholder?: string;
}

/** Options for numeric prompt */
export interface NumberPromptOptions {
  /** Default value */
  default?: number;
  /** Minimum allowed value */
  min?: number;
  /** Maximum allowed value */
  max?: number;
  /** Whether this field is required */
  required?: boolean;
  /** Validation function */
  validate?: (value: number) => string | boolean | undefined;
}

/** A choice item for select/multiselect prompts */
export interface Choice {
  /** Display label */
  label: string;
  /** Underlying value */
  value: string;
  /** Whether the choice is disabled */
  disabled?: boolean;
  /** Short hint shown next to the label */
  hint?: string;
}

// ---------------------------------------------------------------------------
// Output Types
// ---------------------------------------------------------------------------

/** Options for table rendering */
export interface TableOptions {
  /** Column headers (if not derived from object keys) */
  headers?: string[];
  /** Column alignment per column index */
  align?: Array<'left' | 'center' | 'right'>;
  /** Whether to show borders */
  border?: boolean;
  /** Minimum column width */
  minWidth?: number;
  /** Maximum column width (longer cells are wrapped) */
  maxWidth?: number;
}

/** Options for progress bar rendering */
export interface ProgressOptions {
  /** Total width of the bar in characters */
  width?: number;
  /** Character for filled portion */
  filled?: string;
  /** Character for empty portion */
  empty?: string;
  /** Whether to show percentage */
  showPercent?: boolean;
  /** Label shown before the bar */
  label?: string;
}

/** A tree node for tree rendering */
export interface TreeNode {
  label: string;
  children?: TreeNode[];
}

// ---------------------------------------------------------------------------
// Config File Types
// ---------------------------------------------------------------------------

/** Options for loadConfig */
export interface LoadConfigOptions {
  /** Directory to start searching from (default: process.cwd()) */
  cwd?: string;
  /** Whether to search parent directories */
  searchParents?: boolean;
  /** Merge with these defaults */
  defaults?: Record<string, unknown>;
}

/** Result of loading a config file */
export interface ConfigResult {
  /** The resolved config values */
  config: Record<string, unknown>;
  /** Path to the config file that was found (or null) */
  filepath: string | null;
}

// ---------------------------------------------------------------------------
// CLI App Types
// ---------------------------------------------------------------------------

/** Global CLI options that are always available */
export interface GlobalOptions {
  help: boolean;
  version: boolean;
  verbose: boolean;
  quiet: boolean;
  noColor: boolean;
}

/** Exit code constants */
export const ExitCode = {
  Success: 0,
  GeneralError: 1,
  MissingArgument: 2,
  InvalidArgument: 3,
  CommandNotFound: 4,
  UnknownOption: 5,
} as const;

export type ExitCodeValue = (typeof ExitCode)[keyof typeof ExitCode];
