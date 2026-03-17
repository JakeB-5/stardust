/**
 * @stardust/logging - Text Formatter (human-readable, ANSI colorized)
 */

import type { LogEntry } from '../types.js';
import type { Formatter } from './formatter.js';
import { LogLevel } from '../types.js';
import { serializeError } from '../entry.js';

// ---------------------------------------------------------------------------
// ANSI color codes (chalk-free)
// ---------------------------------------------------------------------------

const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';
const DIM = '\x1b[2m';

const FG: Record<string, string> = {
  black: '\x1b[30m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
  white: '\x1b[37m',
  gray: '\x1b[90m',
  brightRed: '\x1b[91m',
  brightYellow: '\x1b[93m',
  brightCyan: '\x1b[96m',
};

const LEVEL_COLORS: Record<LogLevel, string> = {
  [LogLevel.Trace]: FG['gray'] ?? '',
  [LogLevel.Debug]: FG['cyan'] ?? '',
  [LogLevel.Info]: FG['green'] ?? '',
  [LogLevel.Warn]: FG['yellow'] ?? '',
  [LogLevel.Error]: FG['red'] ?? '',
  [LogLevel.Fatal]: FG['brightRed'] ?? '',
  [LogLevel.Silent]: '',
};

const LEVEL_LABELS: Record<LogLevel, string> = {
  [LogLevel.Trace]: 'TRACE',
  [LogLevel.Debug]: 'DEBUG',
  [LogLevel.Info]: ' INFO',
  [LogLevel.Warn]: ' WARN',
  [LogLevel.Error]: 'ERROR',
  [LogLevel.Fatal]: 'FATAL',
  [LogLevel.Silent]: '',
};

// ---------------------------------------------------------------------------
// Options
// ---------------------------------------------------------------------------

export interface TextFormatterOptions {
  /** Whether to colorize output. Defaults to auto-detect (process.stdout.isTTY). */
  colorize?: boolean;
  /** Timestamp format. Defaults to 'time'. */
  timestampFormat?: 'iso' | 'time' | 'unix' | 'locale' | 'none';
  /** Max length for stringified data values. Defaults to 200. */
  maxValueLength?: number;
  /** Whether to include pid and hostname. Defaults to false. */
  includeBase?: boolean;
}

// ---------------------------------------------------------------------------
// TextFormatter
// ---------------------------------------------------------------------------

export class TextFormatter implements Formatter {
  private readonly colorize: boolean;
  private readonly timestampFormat: TextFormatterOptions['timestampFormat'];
  private readonly maxValueLength: number;
  private readonly includeBase: boolean;

  constructor(options: TextFormatterOptions = {}) {
    this.colorize = options.colorize ?? Boolean(process.stdout.isTTY);
    this.timestampFormat = options.timestampFormat ?? 'time';
    this.maxValueLength = options.maxValueLength ?? 200;
    this.includeBase = options.includeBase ?? false;
  }

  format(entry: LogEntry): string {
    const parts: string[] = [];

    // Timestamp
    if (this.timestampFormat !== 'none') {
      const ts = this._formatTimestamp(entry.timestamp);
      parts.push(this.colorize ? `${DIM}${ts}${RESET}` : ts);
    }

    // Level
    const label = LEVEL_LABELS[entry.level] ?? entry.levelName.toUpperCase().padStart(5);
    const levelColor = LEVEL_COLORS[entry.level] ?? '';
    parts.push(this.colorize ? `${BOLD}${levelColor}${label}${RESET}` : label);

    // Logger name
    const nameStr = `(${entry.name})`;
    parts.push(this.colorize ? `${FG['magenta']}${nameStr}${RESET}` : nameStr);

    // Base info
    if (this.includeBase) {
      parts.push(`pid=${entry.pid} host=${entry.hostname}`);
    }

    // Message
    parts.push(this.colorize ? `${BOLD}${entry.message}${RESET}` : entry.message);

    // Bindings
    if (entry.bindings && Object.keys(entry.bindings).length > 0) {
      const b = this._formatObject(entry.bindings);
      parts.push(this.colorize ? `${FG['gray']}${b}${RESET}` : b);
    }

    // Data
    if (entry.data && Object.keys(entry.data).length > 0) {
      const d = this._formatObject(entry.data);
      parts.push(this.colorize ? `${FG['brightCyan']}${d}${RESET}` : d);
    }

    let line = parts.join(' ');

    // Error stack trace on next lines
    if (entry.error) {
      const errStr = this._formatError(entry.error);
      line += '\n' + (this.colorize ? `${FG['red']}${errStr}${RESET}` : errStr);
    }

    return line;
  }

  private _formatTimestamp(iso: string): string {
    const d = new Date(iso);
    switch (this.timestampFormat) {
      case 'iso':
        return iso;
      case 'unix':
        return String(Math.floor(d.getTime() / 1000));
      case 'locale':
        return d.toLocaleString();
      case 'time':
      default: {
        const hh = String(d.getHours()).padStart(2, '0');
        const mm = String(d.getMinutes()).padStart(2, '0');
        const ss = String(d.getSeconds()).padStart(2, '0');
        const ms = String(d.getMilliseconds()).padStart(3, '0');
        return `${hh}:${mm}:${ss}.${ms}`;
      }
    }
  }

  private _formatObject(obj: Record<string, unknown>): string {
    const pairs: string[] = [];
    for (const [k, v] of Object.entries(obj)) {
      if (v instanceof Error) {
        pairs.push(`${k}=[Error: ${v.message}]`);
      } else {
        const str = typeof v === 'string' ? v : JSON.stringify(v);
        const truncated =
          str.length > this.maxValueLength ? str.slice(0, this.maxValueLength) + '…' : str;
        pairs.push(`${k}=${truncated}`);
      }
    }
    return pairs.join(' ');
  }

  private _formatError(err: Error): string {
    const serialized = serializeError(err);
    const lines: string[] = [`    ${serialized['type']}: ${serialized['message']}`];
    if (typeof serialized['stack'] === 'string') {
      const stackLines = (serialized['stack'] as string)
        .split('\n')
        .slice(1) // skip first line (same as message)
        .map((l) => `    ${l.trim()}`);
      lines.push(...stackLines);
    }
    return lines.join('\n');
  }
}
