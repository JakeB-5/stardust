/**
 * @stardust/cli - Output Formatting
 *
 * Provides colored console output, table rendering, list/tree display,
 * JSON output, progress bars, and spinner animations.
 */

import {
  bold, dim, red, green, yellow, blue, cyan, magenta,
  stripColors, padEnd, visibleLength,
} from './colors.js';
import type { TableOptions, ProgressOptions, TreeNode } from './types.js';

// ---------------------------------------------------------------------------
// Output class
// ---------------------------------------------------------------------------

export class Output {
  private _stdout: NodeJS.WriteStream;
  private _stderr: NodeJS.WriteStream;
  private _verbose: boolean;
  private _quiet: boolean;
  private _noColor: boolean;
  private _spinnerTimer: ReturnType<typeof setInterval> | null = null;
  private _spinnerMessage: string = '';
  private _spinnerFrameIdx: number = 0;

  private static readonly SPINNER_FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
  private static readonly SPINNER_INTERVAL_MS = 80;

  constructor(opts: {
    stdout?: NodeJS.WriteStream;
    stderr?: NodeJS.WriteStream;
    verbose?: boolean;
    quiet?: boolean;
    noColor?: boolean;
  } = {}) {
    this._stdout = opts.stdout ?? process.stdout;
    this._stderr = opts.stderr ?? process.stderr;
    this._verbose = opts.verbose ?? false;
    this._quiet = opts.quiet ?? false;
    this._noColor = opts.noColor ?? false;
  }

  /** Update runtime flags */
  configure(opts: { verbose?: boolean; quiet?: boolean; noColor?: boolean }): this {
    if (opts.verbose !== undefined) this._verbose = opts.verbose;
    if (opts.quiet !== undefined) this._quiet = opts.quiet;
    if (opts.noColor !== undefined) this._noColor = opts.noColor;
    return this;
  }

  // ---------------------------------------------------------------------------
  // Core write helpers
  // ---------------------------------------------------------------------------

  private write(text: string): void {
    this._stdout.write(text + '\n');
  }

  private writeErr(text: string): void {
    this._stderr.write(text + '\n');
  }

  private c(fn: (t: string) => string, text: string): string {
    return this._noColor ? stripColors(text) : fn(text);
  }

  // ---------------------------------------------------------------------------
  // Log levels
  // ---------------------------------------------------------------------------

  /** Plain log – always shown unless quiet */
  log(message: string, ...args: unknown[]): void {
    if (this._quiet) return;
    this.write(this.interpolate(message, args));
  }

  /** Info message with blue prefix */
  info(message: string, ...args: unknown[]): void {
    if (this._quiet) return;
    const prefix = this.c((t) => bold(blue(t)), 'info');
    this.write(`${prefix} ${this.interpolate(message, args)}`);
  }

  /** Success message with green checkmark */
  success(message: string, ...args: unknown[]): void {
    if (this._quiet) return;
    const prefix = this.c((t) => bold(green(t)), '✓');
    this.write(`${prefix} ${this.interpolate(message, args)}`);
  }

  /** Warning message with yellow prefix */
  warn(message: string, ...args: unknown[]): void {
    const prefix = this.c((t) => bold(yellow(t)), 'warn');
    this.writeErr(`${prefix} ${this.interpolate(message, args)}`);
  }

  /** Error message with red prefix */
  error(message: string, ...args: unknown[]): void {
    const prefix = this.c((t) => bold(red(t)), 'error');
    this.writeErr(`${prefix} ${this.interpolate(message, args)}`);
  }

  /** Debug/verbose message – only shown when verbose is enabled */
  debug(message: string, ...args: unknown[]): void {
    if (!this._verbose) return;
    const prefix = this.c((t) => dim(t), 'debug');
    this.write(`${prefix} ${this.interpolate(message, args)}`);
  }

  /** Print a blank line */
  blank(): void {
    if (!this._quiet) this._stdout.write('\n');
  }

  // ---------------------------------------------------------------------------
  // Table
  // ---------------------------------------------------------------------------

  /**
   * Render tabular data as an ASCII table.
   *
   * @param data     Array of objects (rows) or array of arrays
   * @param options  Rendering options
   */
  table(data: Array<Record<string, unknown>> | Array<unknown[]>, options: TableOptions = {}): void {
    if (this._quiet) return;
    if (data.length === 0) return;

    const rendered = renderTable(data, options, this._noColor);
    this.write(rendered);
  }

  // ---------------------------------------------------------------------------
  // List
  // ---------------------------------------------------------------------------

  /** Render a bulleted list */
  list(items: string[], options: { bullet?: string; indent?: number } = {}): void {
    if (this._quiet) return;
    const bullet = options.bullet ?? '•';
    const indent = ' '.repeat(options.indent ?? 2);
    for (const item of items) {
      this.write(`${indent}${this.c((t) => cyan(t), bullet)} ${item}`);
    }
  }

  // ---------------------------------------------------------------------------
  // Tree
  // ---------------------------------------------------------------------------

  /** Render a tree structure */
  tree(data: TreeNode, options: { indent?: number } = {}): void {
    if (this._quiet) return;
    const lines = renderTree(data, '', true, this._noColor);
    for (const line of lines) {
      this.write(line);
    }
  }

  // ---------------------------------------------------------------------------
  // JSON
  // ---------------------------------------------------------------------------

  /** Print JSON output */
  json(data: unknown, pretty = true): void {
    if (this._quiet) return;
    const output = pretty ? JSON.stringify(data, null, 2) : JSON.stringify(data);
    this.write(output);
  }

  // ---------------------------------------------------------------------------
  // Progress bar
  // ---------------------------------------------------------------------------

  /**
   * Render a progress bar inline (overwrites previous line).
   *
   * @param current  Current value
   * @param total    Total value
   * @param options  Rendering options
   */
  progress(current: number, total: number, options: ProgressOptions = {}): void {
    if (this._quiet) return;

    const width = options.width ?? 30;
    const filled = options.filled ?? '█';
    const empty = options.empty ?? '░';
    const showPercent = options.showPercent ?? true;
    const label = options.label ?? '';

    const pct = total > 0 ? Math.min(1, current / total) : 0;
    const filledCount = Math.round(width * pct);
    const emptyCount = width - filledCount;

    const bar = this.c((t) => green(t), filled.repeat(filledCount)) +
                this.c((t) => dim(t), empty.repeat(emptyCount));

    const pctStr = showPercent ? ` ${Math.round(pct * 100)}%` : '';
    const labelStr = label ? `${label} ` : '';
    const line = `\r${labelStr}[${bar}]${pctStr} ${current}/${total}`;

    this._stdout.write(line);

    if (current >= total) {
      this._stdout.write('\n');
    }
  }

  // ---------------------------------------------------------------------------
  // Spinner
  // ---------------------------------------------------------------------------

  /** Start a spinner animation with the given message */
  spinner(message: string): SpinnerHandle {
    const frames = Output.SPINNER_FRAMES;
    let frameIdx = 0;
    const noColor = this._noColor;
    const stdout = this._stdout;

    // Stop any existing spinner
    this.stopSpinner();

    this._spinnerMessage = message;
    this._spinnerFrameIdx = 0;

    const timer = setInterval(() => {
      const frame = frames[frameIdx % frames.length]!;
      const colored = noColor ? frame : cyan(frame);
      stdout.write(`\r${colored} ${message}`);
      frameIdx++;
    }, Output.SPINNER_INTERVAL_MS);

    this._spinnerTimer = timer;

    const self = this;

    return {
      update(newMessage: string): void {
        self._spinnerMessage = newMessage;
        message = newMessage;
      },
      succeed(successMessage?: string): void {
        self.stopSpinner();
        const icon = noColor ? '✓' : green('✓');
        stdout.write(`\r${icon} ${successMessage ?? message}\n`);
      },
      fail(failMessage?: string): void {
        self.stopSpinner();
        const icon = noColor ? '✗' : red('✗');
        stdout.write(`\r${icon} ${failMessage ?? message}\n`);
      },
      stop(): void {
        self.stopSpinner();
        stdout.write('\r\x1b[K'); // clear line
      },
    };
  }

  private stopSpinner(): void {
    if (this._spinnerTimer !== null) {
      clearInterval(this._spinnerTimer);
      this._spinnerTimer = null;
    }
  }

  // ---------------------------------------------------------------------------
  // Utility
  // ---------------------------------------------------------------------------

  private interpolate(message: string, args: unknown[]): string {
    if (args.length === 0) return message;
    let i = 0;
    return message.replace(/%[sdio]/g, () => {
      const val = args[i++];
      return val !== undefined ? String(val) : '';
    });
  }
}

// ---------------------------------------------------------------------------
// SpinnerHandle interface
// ---------------------------------------------------------------------------

export interface SpinnerHandle {
  update(message: string): void;
  succeed(message?: string): void;
  fail(message?: string): void;
  stop(): void;
}

// ---------------------------------------------------------------------------
// Table rendering
// ---------------------------------------------------------------------------

function renderTable(
  data: Array<Record<string, unknown>> | Array<unknown[]>,
  options: TableOptions,
  noColor: boolean,
): string {
  const isObjectArray = data.length > 0 && !Array.isArray(data[0]);

  let headers: string[];
  let rows: string[][];

  if (isObjectArray) {
    const objData = data as Array<Record<string, unknown>>;
    headers = options.headers ?? Object.keys(objData[0]!);
    rows = objData.map(row => headers.map(h => String(row[h] ?? '')));
  } else {
    const arrData = data as Array<unknown[]>;
    if (options.headers) {
      headers = options.headers;
      rows = arrData.map(row => row.map(String));
    } else {
      headers = [];
      rows = arrData.map(row => row.map(String));
    }
  }

  // Compute column widths
  const allRows = headers.length > 0 ? [headers, ...rows] : rows;
  const colCount = Math.max(...allRows.map(r => r.length));
  const colWidths: number[] = Array(colCount).fill(0) as number[];

  for (const row of allRows) {
    for (let c = 0; c < row.length; c++) {
      const cell = row[c] ?? '';
      colWidths[c] = Math.max(colWidths[c] ?? 0, cell.length);
    }
  }

  if (options.minWidth !== undefined) {
    for (let c = 0; c < colCount; c++) {
      colWidths[c] = Math.max(colWidths[c] ?? 0, options.minWidth);
    }
  }

  const border = options.border ?? true;
  const align = options.align ?? [];

  const lines: string[] = [];

  function renderRow(row: string[], colorFn?: (t: string) => string): string {
    const cells = row.map((cell, c) => {
      const width = colWidths[c] ?? cell.length;
      const alignment = align[c] ?? 'left';
      let padded: string;
      if (alignment === 'right') {
        padded = cell.padStart(width);
      } else if (alignment === 'center') {
        const totalPad = width - cell.length;
        const leftPad = Math.floor(totalPad / 2);
        const rightPad = totalPad - leftPad;
        padded = ' '.repeat(leftPad) + cell + ' '.repeat(rightPad);
      } else {
        padded = cell.padEnd(width);
      }
      return colorFn && !noColor ? colorFn(padded) : padded;
    });
    if (border) {
      return `| ${cells.join(' | ')} |`;
    }
    return cells.join('  ');
  }

  function renderSeparator(): string {
    const parts = colWidths.map(w => '-'.repeat((w ?? 0) + 2));
    if (border) {
      return `+${parts.join('+')}+`;
    }
    return parts.join('--');
  }

  if (border) lines.push(renderSeparator());

  if (headers.length > 0) {
    lines.push(renderRow(headers, (t) => bold(t)));
    lines.push(renderSeparator());
  }

  for (const row of rows) {
    lines.push(renderRow(row));
  }

  if (border) lines.push(renderSeparator());

  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Tree rendering
// ---------------------------------------------------------------------------

function renderTree(node: TreeNode, prefix: string, isLast: boolean, noColor: boolean): string[] {
  const lines: string[] = [];
  const connector = isLast ? '└── ' : '├── ';
  const childPrefix = isLast ? '    ' : '│   ';

  const label = noColor ? node.label : bold(node.label);
  lines.push(prefix + connector + label);

  if (node.children && node.children.length > 0) {
    for (let i = 0; i < node.children.length; i++) {
      const child = node.children[i]!;
      const childIsLast = i === node.children.length - 1;
      const childLines = renderTree(child, prefix + childPrefix, childIsLast, noColor);
      lines.push(...childLines);
    }
  }

  return lines;
}

// ---------------------------------------------------------------------------
// Default singleton output instance
// ---------------------------------------------------------------------------

export const output = new Output();
