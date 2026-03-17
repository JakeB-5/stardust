/**
 * @stardust/logging - Base Transport Interface
 */

import type { LogEntry, TransportOptions } from '../types.js';
import type { Formatter } from '../formatters/formatter.js';
import { LOG_LEVEL_VALUES, LogLevel } from '../types.js';

export type { TransportOptions };

export interface Transport {
  /** Log a single entry. */
  log(entry: LogEntry): void;
  /** Flush any buffered entries. Optional. */
  flush?(): Promise<void>;
  /** Close / release resources. Optional. */
  close?(): Promise<void>;
}

// ---------------------------------------------------------------------------
// BaseTransport - shared level filtering helper
// ---------------------------------------------------------------------------

export abstract class BaseTransport implements Transport {
  protected readonly minLevel: LogLevel;
  protected readonly formatter: Formatter | undefined;

  constructor(options: TransportOptions = {}) {
    this.minLevel =
      options.level !== undefined ? LOG_LEVEL_VALUES[options.level] : LogLevel.Trace;
    this.formatter = options.formatter;
  }

  /** Returns true if this transport should handle the given level. */
  protected isLevelEnabled(level: LogLevel): boolean {
    return level >= this.minLevel;
  }

  abstract log(entry: LogEntry): void;
}
