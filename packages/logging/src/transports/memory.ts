/**
 * @stardust/logging - Memory Transport (for testing)
 *
 * Stores log entries in memory. Useful for unit testing.
 */

import type { LogEntry, TransportOptions } from '../types.js';
import { LogLevel, LOG_LEVEL_VALUES, type LogLevelName } from '../types.js';
import { BaseTransport } from './transport.js';

export interface MemoryTransportOptions extends TransportOptions {
  /** Maximum number of entries to retain. Defaults to 1000. */
  maxEntries?: number;
}

export class MemoryTransport extends BaseTransport {
  private readonly _entries: LogEntry[] = [];
  private readonly _maxEntries: number;

  constructor(options: MemoryTransportOptions = {}) {
    super(options);
    this._maxEntries = options.maxEntries ?? 1000;
  }

  log(entry: LogEntry): void {
    if (!this.isLevelEnabled(entry.level)) return;

    this._entries.push(entry);

    // Trim if over capacity
    if (this._entries.length > this._maxEntries) {
      this._entries.splice(0, this._entries.length - this._maxEntries);
    }
  }

  /** Return a copy of all stored entries. */
  getEntries(): LogEntry[] {
    return [...this._entries];
  }

  /** Return entries matching a specific level name. */
  findByLevel(level: LogLevelName): LogEntry[] {
    const numeric = LOG_LEVEL_VALUES[level];
    return this._entries.filter((e) => e.level === numeric);
  }

  /** Return entries whose message contains the given substring. */
  findByMessage(substring: string): LogEntry[] {
    return this._entries.filter((e) => e.message.includes(substring));
  }

  /** Return the most recent N entries. */
  tail(n: number): LogEntry[] {
    return this._entries.slice(-n);
  }

  /** Return count of entries at or above the given level. */
  countByLevel(level: LogLevelName): number {
    const numeric = LOG_LEVEL_VALUES[level];
    return this._entries.filter((e) => e.level === numeric).length;
  }

  /** Clear all stored entries. */
  clear(): void {
    this._entries.length = 0;
  }

  get length(): number {
    return this._entries.length;
  }
}
