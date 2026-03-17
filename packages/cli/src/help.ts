/**
 * @stardust/cli - Help Text Generation
 *
 * Generates formatted help text from command definitions.
 * Supports column alignment, line wrapping, color output, and custom formatters.
 */

import { bold, cyan, yellow, dim, green, stripColors, padEnd } from './colors.js';
import type { CommandInfo, ArgumentDefinition, OptionDefinition, SubcommandInfo, HelpFormatterFn } from './types.js';

// ---------------------------------------------------------------------------
// HelpFormatter class
// ---------------------------------------------------------------------------

export interface HelpFormatterOptions {
  /** Terminal width for wrapping (default: 80) */
  width?: number;
  /** Indent for section content (default: 2) */
  indent?: number;
  /** Whether to use colors */
  colors?: boolean;
  /** Custom formatter function (overrides built-in generation) */
  formatter?: HelpFormatterFn;
}

export class HelpFormatter {
  private readonly width: number;
  private readonly indent: number;
  private readonly useColors: boolean;
  private customFormatter: HelpFormatterFn | undefined;

  constructor(opts: HelpFormatterOptions = {}) {
    this.width = opts.width ?? 80;
    this.indent = opts.indent ?? 2;
    this.useColors = opts.colors ?? true;
    this.customFormatter = opts.formatter;
  }

  /** Override with a custom formatter */
  setFormatter(fn: HelpFormatterFn): this {
    this.customFormatter = fn;
    return this;
  }

  // ---------------------------------------------------------------------------
  // Main entry point
  // ---------------------------------------------------------------------------

  /** Generate complete help text for a command */
  format(info: CommandInfo): string {
    if (this.customFormatter) {
      return this.customFormatter(info);
    }
    return this.buildHelp(info);
  }

  // ---------------------------------------------------------------------------
  // Section builders
  // ---------------------------------------------------------------------------

  private buildHelp(info: CommandInfo): string {
    const sections: string[] = [];

    // Description
    if (info.description) {
      sections.push(this.wrap(info.description, 0));
      sections.push('');
    }

    // Usage
    sections.push(this.sectionHeader('Usage:'));
    sections.push(this.pad(this.formatUsage(info)));
    sections.push('');

    // Aliases
    if (info.aliases.length > 0) {
      sections.push(this.sectionHeader('Aliases:'));
      sections.push(this.pad(info.aliases.join(', ')));
      sections.push('');
    }

    // Subcommands
    if (info.subcommands.length > 0) {
      sections.push(this.sectionHeader('Commands:'));
      sections.push(this.formatSubcommands(info.subcommands));
      sections.push('');
    }

    // Arguments
    if (info.arguments.length > 0) {
      sections.push(this.sectionHeader('Arguments:'));
      sections.push(this.formatArguments(info.arguments));
      sections.push('');
    }

    // Options
    if (info.options.length > 0) {
      sections.push(this.sectionHeader('Options:'));
      sections.push(this.formatOptions(info.options));
      sections.push('');
    }

    // Examples
    if (info.examples.length > 0) {
      sections.push(this.sectionHeader('Examples:'));
      sections.push(this.formatExamples(info.examples));
      sections.push('');
    }

    // Remove trailing blank line
    while (sections.length > 0 && sections[sections.length - 1] === '') {
      sections.pop();
    }

    return sections.join('\n');
  }

  // ---------------------------------------------------------------------------
  // Usage line
  // ---------------------------------------------------------------------------

  private formatUsage(info: CommandInfo): string {
    return info.usage;
  }

  // ---------------------------------------------------------------------------
  // Subcommands table
  // ---------------------------------------------------------------------------

  private formatSubcommands(subs: SubcommandInfo[]): string {
    const col1Width = Math.max(...subs.map(s => s.name.length)) + 2;
    const lines: string[] = [];

    for (const sub of subs) {
      const nameCol = this.colorize(
        padEnd(sub.name, col1Width),
        (t) => cyan(t),
      );
      const aliasHint = sub.aliases.length > 0
        ? this.colorize(` (${sub.aliases.join(', ')})`, (t) => dim(t))
        : '';
      const desc = this.wrapDescription(sub.description + aliasHint, col1Width + this.indent);
      lines.push(this.pad(nameCol + desc));
    }

    return lines.join('\n');
  }

  // ---------------------------------------------------------------------------
  // Arguments table
  // ---------------------------------------------------------------------------

  private formatArguments(args: ArgumentDefinition[]): string {
    const col1Width = Math.max(...args.map(a => a.name.length)) + 2;
    const lines: string[] = [];

    for (const arg of args) {
      const nameText = arg.config.required ? `<${arg.displayName}>` : `[${arg.displayName}]`;
      const variadicSuffix = arg.config.variadic ? '...' : '';
      const nameCol = this.colorize(
        padEnd(nameText + variadicSuffix, col1Width),
        (t) => yellow(t),
      );
      let desc = arg.config.description ?? '';
      if (!arg.config.required) {
        desc += this.colorize(' [optional]', (t) => dim(t));
      }
      if (arg.config.default !== undefined) {
        desc += this.colorize(` (default: ${arg.config.default})`, (t) => dim(t));
      }
      const descWrapped = this.wrapDescription(desc, col1Width + this.indent);
      lines.push(this.pad(nameCol + descWrapped));
    }

    return lines.join('\n');
  }

  // ---------------------------------------------------------------------------
  // Options table
  // ---------------------------------------------------------------------------

  private formatOptions(opts: OptionDefinition[]): string {
    // Determine width for the flags column
    const flagStrings = opts.map(o => this.buildFlagDisplay(o));
    const col1Width = Math.max(...flagStrings.map(f => stripColors(f).length)) + 2;
    const lines: string[] = [];

    for (let idx = 0; idx < opts.length; idx++) {
      const opt = opts[idx]!;
      const flagDisplay = this.colorize(
        padEnd(flagStrings[idx]!, col1Width),
        (t) => green(t),
      );
      let desc = opt.config.description ?? '';
      if (opt.config.required) {
        desc += this.colorize(' [required]', (t) => dim(t));
      }
      if (opt.config.default !== undefined) {
        desc += this.colorize(` (default: ${String(opt.config.default)})`, (t) => dim(t));
      }
      if (opt.config.choices) {
        desc += this.colorize(` [choices: ${opt.config.choices.join('|')}]`, (t) => dim(t));
      }
      const descWrapped = this.wrapDescription(desc, col1Width + this.indent);
      lines.push(this.pad(flagDisplay + descWrapped));
    }

    return lines.join('\n');
  }

  /** Build the flags display string for an option */
  private buildFlagDisplay(opt: OptionDefinition): string {
    const parts: string[] = [];
    if (opt.short) {
      parts.push(`-${opt.short},`);
    }
    parts.push(`--${opt.long}`);
    if (opt.takesValue) {
      parts.push(`<${opt.long}>`);
    }
    return parts.join(' ');
  }

  // ---------------------------------------------------------------------------
  // Examples section
  // ---------------------------------------------------------------------------

  private formatExamples(examples: string[]): string {
    return examples
      .map(ex => this.pad(this.colorize(ex, (t) => dim(t))))
      .join('\n');
  }

  // ---------------------------------------------------------------------------
  // Text utilities
  // ---------------------------------------------------------------------------

  private sectionHeader(title: string): string {
    return this.useColors ? bold(title) : title;
  }

  private pad(text: string, extra = 0): string {
    const spaces = ' '.repeat(this.indent + extra);
    return spaces + text;
  }

  /** Wrap plain text to fit within this.width columns */
  private wrap(text: string, indentLevel: number): string {
    const maxWidth = this.width - indentLevel;
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let current = '';

    for (const word of words) {
      if (current.length === 0) {
        current = word;
      } else if (current.length + 1 + word.length <= maxWidth) {
        current += ' ' + word;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current.length > 0) lines.push(current);

    const prefix = ' '.repeat(indentLevel);
    return lines.map(l => prefix + l).join('\n');
  }

  /**
   * Wrap a description that continues after a left-column of `colWidth`.
   * First line continues on same line; subsequent lines are indented to colWidth.
   */
  private wrapDescription(text: string, colWidth: number): string {
    if (!text) return '';
    const available = this.width - colWidth - this.indent;
    const stripped = stripColors(text);

    if (stripped.length <= available) {
      return text;
    }

    // Split into words (respect ANSI but approximate)
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let current = '';

    for (const word of words) {
      const wordVisible = stripColors(word).length;
      const currentVisible = stripColors(current).length;

      if (current.length === 0) {
        current = word;
      } else if (currentVisible + 1 + wordVisible <= available) {
        current += ' ' + word;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current.length > 0) lines.push(current);

    const continuation = '\n' + ' '.repeat(colWidth + this.indent);
    return lines.join(continuation);
  }

  private colorize(text: string, fn: (t: string) => string): string {
    return this.useColors ? fn(text) : text;
  }
}

// ---------------------------------------------------------------------------
// Standalone helper
// ---------------------------------------------------------------------------

/**
 * Generate help text for a command info object using default settings.
 */
export function formatHelp(info: CommandInfo, opts?: HelpFormatterOptions): string {
  return new HelpFormatter(opts).format(info);
}
