/**
 * @stardust/cli - CLI Application
 *
 * Main entry point for building CLI tools. Handles command registration,
 * argument parsing, help display, version output, and error handling.
 */

import { Command } from './command.js';
import { HelpFormatter } from './help.js';
import { Output } from './output.js';
import { setColorEnabled } from './colors.js';
import { ParseError } from './parser.js';
import type {
  CommandConfig,
  ActionHandler,
  CommandContext,
  GlobalOptions,
  ExitCodeValue,
} from './types.js';
import { ExitCode } from './types.js';

// ---------------------------------------------------------------------------
// CLIApp class
// ---------------------------------------------------------------------------

export class CLIApp {
  private _name: string = 'cli';
  private _version: string = '0.0.0';
  private _description: string = '';
  private _commands: Map<string, Command> = new Map();
  private _defaultCommand: Command | undefined;
  private _helpFormatter: HelpFormatter;
  private _output: Output;
  /** Whether to call process.exit on errors (can be disabled for testing) */
  private _exitOnError: boolean = true;

  // Global option definitions added to every command's help
  private static readonly GLOBAL_OPTIONS = [
    { flags: '--help, -h',    description: 'Show help' },
    { flags: '--version, -V', description: 'Show version' },
    { flags: '--verbose',     description: 'Enable verbose output' },
    { flags: '--quiet, -q',   description: 'Suppress output' },
    { flags: '--no-color',    description: 'Disable color output' },
  ];

  constructor() {
    this._helpFormatter = new HelpFormatter();
    this._output = new Output();
  }

  // ---------------------------------------------------------------------------
  // Metadata
  // ---------------------------------------------------------------------------

  /** Set the application name */
  name(name: string): this {
    this._name = name;
    return this;
  }

  /** Set the application version */
  version(ver: string): this {
    this._version = ver;
    return this;
  }

  /** Set the application description */
  description(desc: string): this {
    this._description = desc;
    return this;
  }

  /** Disable process.exit (useful for testing) */
  noExit(): this {
    this._exitOnError = false;
    return this;
  }

  /** Set a custom help formatter */
  useFormatter(formatter: HelpFormatter): this {
    this._helpFormatter = formatter;
    return this;
  }

  // ---------------------------------------------------------------------------
  // Command registration
  // ---------------------------------------------------------------------------

  /**
   * Register a named command.
   *
   * @param name    Command name
   * @param config  Command configuration (description, action, aliases)
   * @returns       The Command instance for further configuration
   *
   * @example
   *   app.command('build', { description: 'Build the project' })
   *      .option('--output, -o <dir>', { description: 'Output directory' })
   *      .action(async (ctx) => { ... })
   */
  command(name: string, config: CommandConfig = {}): Command {
    const cmd = new Command(name, config);
    this._commands.set(name, cmd);
    // Register aliases
    for (const alias of cmd.aliases) {
      this._commands.set(alias, cmd);
    }
    return cmd;
  }

  /**
   * Register an already-created Command.
   */
  addCommand(cmd: Command): this {
    this._commands.set(cmd.name, cmd);
    for (const alias of cmd.aliases) {
      this._commands.set(alias, cmd);
    }
    return this;
  }

  /**
   * Set the default command (executed when no subcommand matches).
   *
   * @param config  Command configuration
   * @returns       The Command instance
   */
  defaultCommand(config: CommandConfig = {}): Command {
    const cmd = new Command('__default__', config);
    this._defaultCommand = cmd;
    return cmd;
  }

  // ---------------------------------------------------------------------------
  // Parse & run
  // ---------------------------------------------------------------------------

  /**
   * Parse argv and execute the matching command.
   * Defaults to process.argv.slice(2).
   */
  async parse(argv?: string[]): Promise<void> {
    const args = argv ?? process.argv.slice(2);
    await this._run(args);
  }

  /** Alias for parse() */
  async run(argv?: string[]): Promise<void> {
    return this.parse(argv);
  }

  // ---------------------------------------------------------------------------
  // Internal execution
  // ---------------------------------------------------------------------------

  private async _run(argv: string[]): Promise<void> {
    try {
      // Extract global flags first (before delegating to commands)
      const global = this._extractGlobalFlags(argv);

      // Apply color setting immediately
      if (global.noColor) {
        setColorEnabled(false);
        this._output.configure({ noColor: true });
      }

      this._output.configure({
        verbose: global.verbose,
        quiet: global.quiet,
        noColor: global.noColor,
      });

      // --version
      if (global.version) {
        process.stdout.write(`${this._name}/${this._version}\n`);
        return;
      }

      // Strip global flags from argv before passing to commands
      const cleanedArgv = this._stripGlobalFlags(argv);

      // Find command
      const firstArg = cleanedArgv[0];

      // --help with no command → root help
      if (global.help && !firstArg) {
        this._printRootHelp();
        return;
      }

      if (firstArg && !firstArg.startsWith('-')) {
        const cmd = this._commands.get(firstArg);
        if (cmd) {
          // --help for specific command
          if (global.help) {
            this._printCommandHelp(cmd);
            return;
          }
          await this._executeCommand(cmd, cleanedArgv.slice(1), global, cleanedArgv);
          return;
        }
      }

      // No matching named command — try default
      if (this._defaultCommand) {
        if (global.help) {
          this._printCommandHelp(this._defaultCommand);
          return;
        }
        await this._executeCommand(this._defaultCommand, cleanedArgv, global, cleanedArgv);
        return;
      }

      // No command and no default
      if (global.help || cleanedArgv.length === 0) {
        this._printRootHelp();
        return;
      }

      // Unknown command
      if (firstArg) {
        this._output.error(`Unknown command: ${firstArg}`);
        this._output.log('');
        this._printRootHelp();
        this._exit(ExitCode.CommandNotFound);
      } else {
        this._printRootHelp();
      }
    } catch (err) {
      this._handleError(err);
    }
  }

  private async _executeCommand(
    cmd: Command,
    argv: string[],
    global: GlobalOptions,
    rawArgv: string[],
  ): Promise<void> {
    const ctx: Omit<CommandContext, 'args' | 'options' | 'argv'> = {
      appName: this._name,
      appVersion: this._version,
      verbose: global.verbose,
      quiet: global.quiet,
      noColor: global.noColor,
    };

    await cmd.execute(argv, ctx);
  }

  // ---------------------------------------------------------------------------
  // Global flag extraction
  // ---------------------------------------------------------------------------

  private _extractGlobalFlags(argv: string[]): GlobalOptions {
    const flags: GlobalOptions = {
      help: false,
      version: false,
      verbose: false,
      quiet: false,
      noColor: false,
    };

    for (const arg of argv) {
      if (arg === '--help' || arg === '-h') flags.help = true;
      if (arg === '--version' || arg === '-V') flags.version = true;
      if (arg === '--verbose') flags.verbose = true;
      if (arg === '--quiet' || arg === '-q') flags.quiet = true;
      if (arg === '--no-color') flags.noColor = true;
    }

    return flags;
  }

  private _stripGlobalFlags(argv: string[]): string[] {
    const globalFlags = new Set([
      '--help', '-h',
      '--version', '-V',
      '--verbose',
      '--quiet', '-q',
      '--no-color',
    ]);
    return argv.filter(a => !globalFlags.has(a));
  }

  // ---------------------------------------------------------------------------
  // Help generation
  // ---------------------------------------------------------------------------

  private _printRootHelp(): void {
    const lines: string[] = [];

    if (this._description) {
      lines.push(this._description);
      lines.push('');
    }

    lines.push(`Usage: ${this._name} [command] [options]`);
    lines.push('');

    // Commands
    const uniqueCommands = this._uniqueCommands();
    if (uniqueCommands.length > 0) {
      lines.push('Commands:');
      const maxLen = Math.max(...uniqueCommands.map(c => c.name.length));
      for (const cmd of uniqueCommands) {
        const name = cmd.name.padEnd(maxLen + 2);
        lines.push(`  ${name}${cmd.description}`);
      }
      lines.push('');
    }

    lines.push('Global Options:');
    for (const opt of CLIApp.GLOBAL_OPTIONS) {
      const flags = opt.flags.padEnd(20);
      lines.push(`  ${flags}${opt.description}`);
    }

    process.stdout.write(lines.join('\n') + '\n');
  }

  private _printCommandHelp(cmd: Command): void {
    const info = cmd.toInfo(this._name);

    // Inject global options into the help display
    const globalOptDefs = CLIApp.GLOBAL_OPTIONS.map(o => ({
      long: o.flags.replace(/^--([a-z-]+).*$/, '$1'),
      short: undefined as string | undefined,
      takesValue: false,
      flags: o.flags,
      config: { description: o.description },
    }));

    const enrichedInfo = {
      ...info,
      options: [...info.options, ...globalOptDefs],
    };

    const helpText = this._helpFormatter.format(enrichedInfo);
    process.stdout.write(helpText + '\n');
  }

  // ---------------------------------------------------------------------------
  // Error handling
  // ---------------------------------------------------------------------------

  private _handleError(err: unknown): void {
    if (err instanceof ParseError) {
      this._output.error(err.message);
      this._exit(ExitCode.InvalidArgument);
    } else if (err instanceof Error) {
      this._output.error(err.message);
      if (this._output['_verbose']) {
        process.stderr.write(err.stack ?? '' + '\n');
      }
      this._exit(ExitCode.GeneralError);
    } else {
      this._output.error(String(err));
      this._exit(ExitCode.GeneralError);
    }
  }

  private _exit(code: ExitCodeValue): void {
    if (this._exitOnError) {
      process.exit(code);
    } else {
      throw new ExitError(code);
    }
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private _uniqueCommands(): Command[] {
    const seen = new Set<string>();
    const result: Command[] = [];
    for (const cmd of this._commands.values()) {
      if (!seen.has(cmd.name)) {
        seen.add(cmd.name);
        result.push(cmd);
      }
    }
    return result;
  }
}

// ---------------------------------------------------------------------------
// ExitError (thrown instead of process.exit in test mode)
// ---------------------------------------------------------------------------

export class ExitError extends Error {
  readonly code: ExitCodeValue;

  constructor(code: ExitCodeValue) {
    super(`Process exited with code ${code}`);
    this.name = 'ExitError';
    this.code = code;
  }
}

// ---------------------------------------------------------------------------
// Factory helper
// ---------------------------------------------------------------------------

/**
 * Create a new CLIApp instance.
 *
 * @example
 *   const app = createApp()
 *     .name('mytool')
 *     .version('1.0.0')
 *     .description('My CLI tool')
 *
 *   app.command('greet').action(ctx => console.log('Hello!'))
 *   await app.run()
 */
export function createApp(): CLIApp {
  return new CLIApp();
}
