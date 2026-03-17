/**
 * @stardust/logging - Core Logger
 */

import type { Transport } from './transports/transport.js';
import type { LoggerOptions } from './types.js';
import { LogLevel, LOG_LEVEL_VALUES, LOG_LEVEL_NAMES, type LogLevelName } from './types.js';
import { createLogEntry } from './entry.js';
import { getContext } from './context.js';

export class Logger {
  private readonly _name: string;
  private _level: LogLevel;
  private readonly _transports: Transport[];
  private readonly _bindings: Record<string, unknown>;

  constructor(options: LoggerOptions = {}) {
    this._name = options.name ?? 'root';
    this._level = options.level !== undefined
      ? LOG_LEVEL_VALUES[options.level]
      : LogLevel.Info;
    this._transports = options.transports ? [...options.transports] : [];
    this._bindings = options.bindings ? { ...options.bindings } : {};
  }

  // ---------------------------------------------------------------------------
  // Level management
  // ---------------------------------------------------------------------------

  setLevel(level: LogLevelName): void {
    this._level = LOG_LEVEL_VALUES[level];
  }

  getLevel(): LogLevelName {
    return LOG_LEVEL_NAMES[this._level];
  }

  isLevelEnabled(level: LogLevelName): boolean {
    return LOG_LEVEL_VALUES[level] >= this._level;
  }

  silent(): void {
    this._level = LogLevel.Silent;
  }

  // ---------------------------------------------------------------------------
  // Transport management
  // ---------------------------------------------------------------------------

  addTransport(transport: Transport): void {
    this._transports.push(transport);
  }

  removeTransport(transport: Transport): void {
    const idx = this._transports.indexOf(transport);
    if (idx !== -1) this._transports.splice(idx, 1);
  }

  getTransports(): Transport[] {
    return [...this._transports];
  }

  // ---------------------------------------------------------------------------
  // Child logger
  // ---------------------------------------------------------------------------

  child(bindings: Record<string, unknown>): Logger {
    return new Logger({
      name: this._name,
      level: LOG_LEVEL_NAMES[this._level],
      transports: this._transports,
      bindings: { ...this._bindings, ...bindings },
    });
  }

  // ---------------------------------------------------------------------------
  // Log methods
  // ---------------------------------------------------------------------------

  trace(message: string, data?: Record<string, unknown>): void {
    this._log(LogLevel.Trace, message, data);
  }

  debug(message: string, data?: Record<string, unknown>): void {
    this._log(LogLevel.Debug, message, data);
  }

  info(message: string, data?: Record<string, unknown>): void {
    this._log(LogLevel.Info, message, data);
  }

  warn(message: string, data?: Record<string, unknown>): void {
    this._log(LogLevel.Warn, message, data);
  }

  error(message: string, data?: Record<string, unknown>): void {
    this._log(LogLevel.Error, message, data);
  }

  fatal(message: string, data?: Record<string, unknown>): void {
    this._log(LogLevel.Fatal, message, data);
  }

  // ---------------------------------------------------------------------------
  // Core dispatch
  // ---------------------------------------------------------------------------

  private _log(level: LogLevel, message: string, data?: Record<string, unknown>): void {
    if (level < this._level) return;
    if (this._transports.length === 0) return;

    // Merge async context into data
    const ctx = getContext();
    const mergedData = Object.keys(ctx).length > 0
      ? { ...ctx, ...(data ?? {}) }
      : data;

    const entry = createLogEntry(level, message, this._name, mergedData, this._bindings);

    for (const transport of this._transports) {
      try {
        transport.log(entry);
      } catch {
        // Transports must never crash the application
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Accessors
  // ---------------------------------------------------------------------------

  get name(): string {
    return this._name;
  }
}
