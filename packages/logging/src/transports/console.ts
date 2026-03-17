/**
 * @stardust/logging - Console Transport
 *
 * Writes to stdout for trace/debug/info/warn, stderr for error/fatal.
 * Supports TTY colorization and pretty/JSON modes.
 */

import type { LogEntry, TransportOptions } from '../types.js';
import { LogLevel } from '../types.js';
import { BaseTransport } from './transport.js';
import { JsonFormatter } from '../formatters/json.js';
import { TextFormatter } from '../formatters/text.js';

export interface ConsoleTransportOptions extends TransportOptions {
  /**
   * 'pretty' = human-readable text (default when TTY)
   * 'json'   = newline-delimited JSON
   */
  mode?: 'pretty' | 'json';
  /** Override colorize. Defaults to auto-detect stdout.isTTY. */
  colorize?: boolean;
}

export class ConsoleTransport extends BaseTransport {
  private readonly _formatter: import('../formatters/formatter.js').Formatter;

  constructor(options: ConsoleTransportOptions = {}) {
    super(options);
    const colorize = options.colorize ?? Boolean(process.stdout.isTTY);
    const mode = options.mode ?? (colorize ? 'pretty' : 'json');

    // Use provided formatter, otherwise pick based on mode
    if (options.formatter) {
      this._formatter = options.formatter;
    } else if (mode === 'pretty') {
      this._formatter = new TextFormatter({ colorize });
    } else {
      this._formatter = new JsonFormatter();
    }
  }

  log(entry: LogEntry): void {
    if (!this.isLevelEnabled(entry.level)) return;

    const line = this._formatter.format(entry);

    if (entry.level >= LogLevel.Error) {
      process.stderr.write(line + '\n');
    } else {
      process.stdout.write(line + '\n');
    }
  }
}
