/**
 * @stardust/cli - Command Definition
 *
 * Provides the Command class for defining CLI commands with arguments,
 * options, subcommands, aliases, and action handlers.
 */

import { ArgParser } from './parser.js';
import type {
  ArgumentConfig,
  ArgumentDefinition,
  OptionConfig,
  OptionDefinition,
  ActionHandler,
  CommandConfig,
  CommandContext,
  CommandInfo,
  SubcommandInfo,
} from './types.js';
import { parseFlags } from './parser.js';

// ---------------------------------------------------------------------------
// Command class
// ---------------------------------------------------------------------------

export class Command {
  private _name: string;
  private _description: string = '';
  private _aliases: string[] = [];
  private _arguments: ArgumentDefinition[] = [];
  private _options: OptionDefinition[] = [];
  private _subcommands: Map<string, Command> = new Map();
  private _action: ActionHandler | undefined;
  private _examples: string[] = [];
  private _parser: ArgParser;

  constructor(name: string, config: CommandConfig = {}) {
    this._name = name;
    if (config.description) this._description = config.description;
    if (config.aliases) this._aliases = [...config.aliases];
    if (config.action) this._action = config.action;

    this._parser = new ArgParser({ unknownOptions: 'collect' });
  }

  // ---------------------------------------------------------------------------
  // Metadata
  // ---------------------------------------------------------------------------

  /** Get the command name */
  get name(): string {
    return this._name;
  }

  /** Get the command description */
  get description(): string {
    return this._description;
  }

  /** Set the command description (fluent) */
  describe(desc: string): this {
    this._description = desc;
    return this;
  }

  // ---------------------------------------------------------------------------
  // Alias
  // ---------------------------------------------------------------------------

  /**
   * Add an alias for this command.
   *
   * @example cmd.alias('i') // allows 'install' to be called as 'i'
   */
  alias(name: string): this {
    if (!this._aliases.includes(name)) {
      this._aliases.push(name);
    }
    return this;
  }

  /** Get all aliases */
  get aliases(): string[] {
    return [...this._aliases];
  }

  // ---------------------------------------------------------------------------
  // Arguments
  // ---------------------------------------------------------------------------

  /**
   * Define a positional argument.
   *
   * Name rules:
   *  - `<name>`   – required argument
   *  - `[name]`   – optional argument
   *  - `<files...>` or `[files...]` – variadic (must be last)
   *
   * @example
   *   cmd.argument('<source>', { description: 'Source file' })
   *   cmd.argument('[dest]',   { description: 'Destination', default: '.' })
   *   cmd.argument('<files...>', { description: 'Files to process' })
   */
  argument(name: string, config: ArgumentConfig = {}): this {
    const isRequired = name.startsWith('<');
    const isVariadic = name.includes('...');
    const displayName = name.replace(/[<>[\]\.]/g, '').trim();

    // Validate: variadic must be last
    const lastArg = this._arguments[this._arguments.length - 1];
    if (lastArg?.config.variadic) {
      throw new Error(
        `Cannot add argument "${name}" after variadic argument "${lastArg.name}"`,
      );
    }

    this._arguments.push({
      name,
      displayName,
      config: {
        ...config,
        required: config.required ?? isRequired,
        variadic: config.variadic ?? isVariadic,
      },
    });

    return this;
  }

  /** Get all argument definitions */
  get argumentDefs(): ArgumentDefinition[] {
    return [...this._arguments];
  }

  // ---------------------------------------------------------------------------
  // Options
  // ---------------------------------------------------------------------------

  /**
   * Define an option (flag).
   *
   * @param flags   e.g. '--output, -o <file>' or '--verbose, -v' or '--count <n>'
   * @param config  option configuration
   *
   * @example
   *   cmd.option('--output, -o <file>', { description: 'Output file' })
   *   cmd.option('--verbose, -v',       { description: 'Verbose mode' })
   *   cmd.option('--count <n>',         { description: 'Count', type: 'number' })
   */
  option(flags: string, config: OptionConfig = {}): this {
    const def = parseFlags(flags, config);
    this._options.push(def);
    this._parser.addOption(flags, config);
    return this;
  }

  /** Get all option definitions */
  get optionDefs(): OptionDefinition[] {
    return [...this._options];
  }

  // ---------------------------------------------------------------------------
  // Action handler
  // ---------------------------------------------------------------------------

  /**
   * Set the action handler for this command.
   * The handler receives a CommandContext with parsed args and options.
   *
   * @example
   *   cmd.action(async (ctx) => {
   *     console.log(ctx.args.source, ctx.options.verbose)
   *   })
   */
  action(handler: ActionHandler): this {
    this._action = handler;
    return this;
  }

  /** Get the registered action handler, if any */
  get actionHandler(): ActionHandler | undefined {
    return this._action;
  }

  // ---------------------------------------------------------------------------
  // Subcommands
  // ---------------------------------------------------------------------------

  /**
   * Register a nested subcommand.
   *
   * @param name    subcommand name
   * @param config  optional configuration (description, action, aliases)
   * @returns       the new Command instance (for chaining subcommand definitions)
   *
   * @example
   *   const add = cmd.subcommand('add', { description: 'Add items' })
   *   add.argument('<item>').action(ctx => ...)
   */
  subcommand(name: string, config: CommandConfig = {}): Command {
    const sub = new Command(name, config);
    this._subcommands.set(name, sub);
    // Register aliases
    for (const alias of sub.aliases) {
      this._subcommands.set(alias, sub);
    }
    return sub;
  }

  /**
   * Register an already-created Command as a subcommand.
   */
  addSubcommand(cmd: Command): this {
    this._subcommands.set(cmd.name, cmd);
    for (const alias of cmd.aliases) {
      this._subcommands.set(alias, cmd);
    }
    return this;
  }

  /** Look up a subcommand by name or alias */
  findSubcommand(name: string): Command | undefined {
    return this._subcommands.get(name);
  }

  /** Get all unique subcommand instances (de-duplicated by name) */
  get subcommands(): Command[] {
    const seen = new Set<string>();
    const result: Command[] = [];
    for (const cmd of this._subcommands.values()) {
      if (!seen.has(cmd.name)) {
        seen.add(cmd.name);
        result.push(cmd);
      }
    }
    return result;
  }

  // ---------------------------------------------------------------------------
  // Examples
  // ---------------------------------------------------------------------------

  /**
   * Add a usage example to be shown in help text.
   *
   * @example
   *   cmd.example('$ mytool build src/ --output dist/')
   */
  example(text: string): this {
    this._examples.push(text);
    return this;
  }

  /** Get all examples */
  get examples(): string[] {
    return [...this._examples];
  }

  // ---------------------------------------------------------------------------
  // Execution
  // ---------------------------------------------------------------------------

  /**
   * Execute this command with the given argv (already sliced past the command name).
   * Resolves subcommands recursively before executing.
   */
  async execute(argv: string[], ctx: Omit<CommandContext, 'args' | 'options' | 'argv'>): Promise<void> {
    // Check if first positional matches a subcommand
    if (argv.length > 0 && !argv[0]!.startsWith('-')) {
      const subName = argv[0]!;
      const sub = this.findSubcommand(subName);
      if (sub) {
        return sub.execute(argv.slice(1), ctx);
      }
    }

    // Parse this command's args
    const parsed = this._parser.parse(argv);

    // Map positional args to named args
    const namedArgs: Record<string, unknown> = {};
    let posIdx = 0;
    for (const argDef of this._arguments) {
      if (argDef.config.variadic) {
        namedArgs[argDef.displayName] = parsed.positional.slice(posIdx);
        posIdx = parsed.positional.length;
      } else {
        const val = parsed.positional[posIdx];
        if (val === undefined && argDef.config.required) {
          throw new Error(`Missing required argument: ${argDef.displayName}`);
        }
        namedArgs[argDef.displayName] = val ?? argDef.config.default;
        posIdx++;
      }
    }

    const commandCtx: CommandContext = {
      ...ctx,
      args: namedArgs as Record<string, import('./types.js').OptionValue>,
      options: parsed.options,
      argv,
    };

    if (this._action) {
      await this._action(commandCtx);
    }
  }

  // ---------------------------------------------------------------------------
  // Serialization for help
  // ---------------------------------------------------------------------------

  /** Serialize this command to a plain CommandInfo object (for help generation) */
  toInfo(appName: string): CommandInfo {
    const usageParts: string[] = [appName, this._name];
    if (this._arguments.length > 0) {
      for (const arg of this._arguments) {
        usageParts.push(arg.name);
      }
    }
    if (this._options.length > 0) {
      usageParts.push('[options]');
    }

    const subInfos: SubcommandInfo[] = this.subcommands.map(sub => ({
      name: sub.name,
      description: sub.description,
      aliases: sub.aliases,
    }));

    return {
      name: this._name,
      description: this._description,
      usage: usageParts.join(' '),
      arguments: this.argumentDefs,
      options: this.optionDefs,
      subcommands: subInfos,
      examples: this.examples,
      aliases: this.aliases,
    };
  }

  /** Return the underlying parser (for direct use in CLIApp) */
  get parser(): ArgParser {
    return this._parser;
  }
}
