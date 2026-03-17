/**
 * @stardust/cli - Argument Parser
 *
 * Parses argv arrays into structured ParsedArgs results.
 * Supports long options (--name), short options (-n), combined short flags (-abc),
 * option values (--name=value or --name value), boolean negation (--no-flag),
 * stop-parsing sentinel (--), unknown option handling, and repeated options.
 */

import type { ParsedArgs, OptionValue, OptionDefinition, OptionConfig } from './types.js';

// ---------------------------------------------------------------------------
// ArgParser class
// ---------------------------------------------------------------------------

export interface ArgParserOptions {
  /**
   * How to handle unknown options.
   * 'error'   – throw an error (default)
   * 'collect' – collect them in ParsedArgs.unknown
   * 'ignore'  – silently ignore them
   */
  unknownOptions?: 'error' | 'collect' | 'ignore';
  /** Allow positional args to be interspersed with options (default: true) */
  allowInterspersed?: boolean;
}

export class ArgParser {
  private readonly options: Map<string, OptionDefinition> = new Map();
  /** Map from short flag letter → long name */
  private readonly shorts: Map<string, string> = new Map();
  private readonly parserOptions: Required<ArgParserOptions>;

  constructor(opts: ArgParserOptions = {}) {
    this.parserOptions = {
      unknownOptions: opts.unknownOptions ?? 'error',
      allowInterspersed: opts.allowInterspersed ?? true,
    };
  }

  // ---------------------------------------------------------------------------
  // Registration
  // ---------------------------------------------------------------------------

  /**
   * Register an option definition so the parser knows how to handle it.
   *
   * @param flags  e.g. "--output, -o <file>" or "--verbose, -v" or "--no-foo"
   * @param config option configuration
   */
  addOption(flags: string, config: OptionConfig = {}): this {
    const def = parseFlags(flags, config);
    this.options.set(def.long, def);
    if (def.short) {
      this.shorts.set(def.short, def.long);
    }
    return this;
  }

  /** Retrieve a registered option by its long name (without --). */
  getOption(longName: string): OptionDefinition | undefined {
    return this.options.get(longName);
  }

  /** All registered options. */
  getOptions(): OptionDefinition[] {
    return Array.from(this.options.values());
  }

  // ---------------------------------------------------------------------------
  // Parsing
  // ---------------------------------------------------------------------------

  /**
   * Parse an argv array (without the node / script entries, i.e. process.argv.slice(2)).
   */
  parse(argv: string[]): ParsedArgs {
    const result: ParsedArgs = {
      positional: [],
      options: {},
      rest: [],
      unknown: [],
    };

    // Pre-populate defaults
    for (const [name, def] of this.options) {
      if (def.config.default !== undefined) {
        result.options[name] = def.config.default;
      } else if (def.config.type === 'boolean' || !def.takesValue) {
        result.options[name] = false;
      }
    }

    let i = 0;
    let stopParsing = false;

    while (i < argv.length) {
      const arg = argv[i];

      // After -- everything is rest
      if (stopParsing) {
        result.rest.push(arg!);
        i++;
        continue;
      }

      // Stop marker
      if (arg === '--') {
        stopParsing = true;
        i++;
        continue;
      }

      // Long option: --name, --name=value, --no-name
      if (arg!.startsWith('--')) {
        i = this.parseLongOption(arg!, argv, i, result);
        continue;
      }

      // Short option: -n, -n value, -abc (combined)
      if (arg!.startsWith('-') && arg!.length > 1 && arg !== '-') {
        i = this.parseShortOption(arg!, argv, i, result);
        continue;
      }

      // Positional
      result.positional.push(arg!);
      i++;

      // If not allowing interspersed, everything after first positional is positional
      if (!this.parserOptions.allowInterspersed) {
        while (i < argv.length) {
          result.positional.push(argv[i]!);
          i++;
        }
      }
    }

    // Validate required options
    for (const [name, def] of this.options) {
      if (def.config.required && result.options[name] === undefined) {
        throw new ParseError(`Missing required option: --${name}`, 'MISSING_REQUIRED_OPTION');
      }
    }

    return result;
  }

  // ---------------------------------------------------------------------------
  // Long option parser
  // ---------------------------------------------------------------------------

  private parseLongOption(
    arg: string,
    argv: string[],
    i: number,
    result: ParsedArgs,
  ): number {
    // Strip leading --
    const raw = arg.slice(2);

    // --no-flag boolean negation
    if (raw.startsWith('no-')) {
      const name = raw.slice(3);
      const def = this.options.get(name);
      if (def && !def.takesValue) {
        result.options[name] = false;
        return i + 1;
      }
    }

    // --name=value inline
    const eqIdx = raw.indexOf('=');
    if (eqIdx !== -1) {
      const name = raw.slice(0, eqIdx);
      const value = raw.slice(eqIdx + 1);
      const def = this.options.get(name);
      if (!def) {
        return this.handleUnknown(`--${name}`, result, i);
      }
      if (!def.takesValue) {
        throw new ParseError(`Option --${name} does not take a value`, 'OPTION_NO_VALUE');
      }
      this.assignOptionValue(result, name, def, value);
      return i + 1;
    }

    // --name [value]
    const name = raw;
    const def = this.options.get(name);
    if (!def) {
      return this.handleUnknown(`--${name}`, result, i);
    }

    if (def.takesValue) {
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('-')) {
        throw new ParseError(`Option --${name} requires a value`, 'MISSING_OPTION_VALUE');
      }
      this.assignOptionValue(result, name, def, next);
      return i + 2;
    } else {
      result.options[name] = true;
      return i + 1;
    }
  }

  // ---------------------------------------------------------------------------
  // Short option parser
  // ---------------------------------------------------------------------------

  private parseShortOption(
    arg: string,
    argv: string[],
    i: number,
    result: ParsedArgs,
  ): number {
    // Strip leading -
    const raw = arg.slice(1);

    // Single short: -n [value] or -n=value
    if (raw.length === 1) {
      const letter = raw;
      const longName = this.shorts.get(letter);
      if (!longName) {
        return this.handleUnknown(`-${letter}`, result, i);
      }
      const def = this.options.get(longName)!;
      if (def.takesValue) {
        const next = argv[i + 1];
        if (next === undefined || next.startsWith('-')) {
          throw new ParseError(`Option -${letter} requires a value`, 'MISSING_OPTION_VALUE');
        }
        this.assignOptionValue(result, longName, def, next);
        return i + 2;
      } else {
        result.options[longName] = true;
        return i + 1;
      }
    }

    // Short option with inline value: -nVALUE (only for single letter then rest)
    const letter = raw[0]!;
    const longName = this.shorts.get(letter);
    if (longName) {
      const def = this.options.get(longName)!;
      if (def.takesValue) {
        // -oFILE style
        const value = raw.slice(1);
        this.assignOptionValue(result, longName, def, value);
        return i + 1;
      }
    }

    // Combined boolean flags: -abc → -a -b -c
    for (let j = 0; j < raw.length; j++) {
      const ch = raw[j]!;
      const lname = this.shorts.get(ch);
      if (!lname) {
        // handle unknown for each character
        this.handleUnknown(`-${ch}`, result, i);
        continue;
      }
      const def = this.options.get(lname)!;
      if (def.takesValue) {
        // rest of the characters is the value
        const rest = raw.slice(j + 1);
        if (rest.length > 0) {
          this.assignOptionValue(result, lname, def, rest);
        } else {
          const next = argv[i + 1];
          if (next === undefined || next.startsWith('-')) {
            throw new ParseError(`Option -${ch} requires a value`, 'MISSING_OPTION_VALUE');
          }
          this.assignOptionValue(result, lname, def, next);
          return i + 2;
        }
        return i + 1;
      } else {
        result.options[lname] = true;
      }
    }
    return i + 1;
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private assignOptionValue(
    result: ParsedArgs,
    name: string,
    def: OptionDefinition,
    rawValue: string,
  ): void {
    const config = def.config;

    // Validate choices
    if (config.choices && !config.choices.includes(rawValue)) {
      throw new ParseError(
        `Invalid value '${rawValue}' for --${name}. Allowed: ${config.choices.join(', ')}`,
        'INVALID_CHOICE',
      );
    }

    let value: OptionValue;

    if (config.type === 'number') {
      const num = Number(rawValue);
      if (isNaN(num)) {
        throw new ParseError(`Option --${name} expects a number, got: ${rawValue}`, 'INVALID_NUMBER');
      }
      value = num;
    } else {
      value = rawValue;
    }

    if (config.multiple) {
      const existing = result.options[name];
      if (Array.isArray(existing)) {
        (existing as string[]).push(rawValue);
      } else {
        result.options[name] = [rawValue];
      }
    } else {
      result.options[name] = value;
    }
  }

  private handleUnknown(flag: string, result: ParsedArgs, i: number): number {
    const mode = this.parserOptions.unknownOptions;
    if (mode === 'error') {
      throw new ParseError(`Unknown option: ${flag}`, 'UNKNOWN_OPTION');
    } else if (mode === 'collect') {
      result.unknown.push(flag);
    }
    // 'ignore' → do nothing
    return i + 1;
  }
}

// ---------------------------------------------------------------------------
// ParseError
// ---------------------------------------------------------------------------

export class ParseError extends Error {
  readonly code: string;

  constructor(message: string, code: string) {
    super(message);
    this.name = 'ParseError';
    this.code = code;
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }
}

// ---------------------------------------------------------------------------
// Flag string parsing helpers
// ---------------------------------------------------------------------------

/**
 * Parse a flags string like "--output, -o <file>" or "--verbose, -v" into
 * an OptionDefinition.
 */
export function parseFlags(flags: string, config: OptionConfig): OptionDefinition {
  // Split on comma and/or space to get individual tokens
  const parts = flags.split(/[\s,]+/).filter(Boolean);

  let long: string | undefined;
  let short: string | undefined;
  let takesValue = false;

  for (const part of parts) {
    if (part.startsWith('--')) {
      long = part.slice(2);
    } else if (part.startsWith('-') && part.length === 2) {
      short = part.slice(1);
    } else if (part.startsWith('<') || part.startsWith('[')) {
      // value placeholder
      takesValue = true;
    }
  }

  if (!long) {
    throw new Error(`Invalid flags string: "${flags}" — must contain a long option (--name)`);
  }

  // If type is explicitly string or number, it takes a value
  if (config.type === 'string' || config.type === 'number') {
    takesValue = true;
  }

  return {
    long,
    short,
    takesValue,
    flags,
    config,
  };
}

// ---------------------------------------------------------------------------
// Standalone parse helper
// ---------------------------------------------------------------------------

/**
 * Quick-parse an argv array with ad-hoc option definitions.
 * Returns a ParsedArgs result.
 */
export function parseArgv(
  argv: string[],
  optionDefs: Array<{ flags: string; config?: OptionConfig }> = [],
  parserOptions?: ArgParserOptions,
): ParsedArgs {
  const parser = new ArgParser(parserOptions);
  for (const { flags, config } of optionDefs) {
    parser.addOption(flags, config);
  }
  return parser.parse(argv);
}
