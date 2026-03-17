/**
 * @stardust/logging - Logger Factory
 */

import type { IContainer } from '@stardust/core';
import type { Transport } from './transports/transport.js';
import type { LoggerFactoryOptions, LoggerOptions, LogLevelName } from './types.js';
import { Logger } from './logger.js';
import { ConsoleTransport } from './transports/console.js';

// ---------------------------------------------------------------------------
// LoggerFactory
// ---------------------------------------------------------------------------

export class LoggerFactory {
  private readonly _loggers = new Map<string, Logger>();
  private readonly _globalTransports: Transport[];
  private _defaultLevel: LogLevelName;
  private readonly _container: IContainer | undefined;

  constructor(options: LoggerFactoryOptions = {}) {
    this._defaultLevel = options.defaultLevel ?? 'info';
    this._globalTransports = options.transports ? [...options.transports] : [];
    this._container = options.container;

    // If no transports specified, add a default console transport
    if (this._globalTransports.length === 0) {
      this._globalTransports.push(new ConsoleTransport());
    }
  }

  // ---------------------------------------------------------------------------
  // Logger creation / retrieval
  // ---------------------------------------------------------------------------

  createLogger(name: string, options: Omit<LoggerOptions, 'name' | 'transports'> = {}): Logger {
    const logger = new Logger({
      name,
      level: options.level ?? this._defaultLevel,
      transports: [...this._globalTransports],
      bindings: options.bindings,
    });
    this._loggers.set(name, logger);
    return logger;
  }

  getLogger(name: string): Logger {
    const existing = this._loggers.get(name);
    if (existing) return existing;
    return this.createLogger(name);
  }

  // ---------------------------------------------------------------------------
  // Global transport management
  // ---------------------------------------------------------------------------

  addGlobalTransport(transport: Transport): void {
    this._globalTransports.push(transport);
    // Add to all existing loggers
    for (const logger of this._loggers.values()) {
      logger.addTransport(transport);
    }
  }

  removeGlobalTransport(transport: Transport): void {
    const idx = this._globalTransports.indexOf(transport);
    if (idx !== -1) this._globalTransports.splice(idx, 1);
    for (const logger of this._loggers.values()) {
      logger.removeTransport(transport);
    }
  }

  getGlobalTransports(): Transport[] {
    return [...this._globalTransports];
  }

  // ---------------------------------------------------------------------------
  // Default level
  // ---------------------------------------------------------------------------

  setDefaultLevel(level: LogLevelName): void {
    this._defaultLevel = level;
  }

  getDefaultLevel(): LogLevelName {
    return this._defaultLevel;
  }

  // ---------------------------------------------------------------------------
  // Flush / close all transports
  // ---------------------------------------------------------------------------

  async flush(): Promise<void> {
    const promises: Promise<void>[] = [];
    for (const t of this._globalTransports) {
      if (t.flush) promises.push(t.flush());
    }
    await Promise.all(promises);
  }

  async close(): Promise<void> {
    const promises: Promise<void>[] = [];
    for (const t of this._globalTransports) {
      if (t.close) promises.push(t.close());
    }
    await Promise.all(promises);
    this._loggers.clear();
  }

  // ---------------------------------------------------------------------------
  // DI container integration
  // ---------------------------------------------------------------------------

  getContainer(): IContainer | undefined {
    return this._container;
  }

  // ---------------------------------------------------------------------------
  // Introspection
  // ---------------------------------------------------------------------------

  getLoggerNames(): string[] {
    return Array.from(this._loggers.keys());
  }

  has(name: string): boolean {
    return this._loggers.has(name);
  }
}

// ---------------------------------------------------------------------------
// Module-level default factory
// ---------------------------------------------------------------------------

let _defaultFactory: LoggerFactory | null = null;

export function getDefaultFactory(): LoggerFactory {
  if (!_defaultFactory) {
    _defaultFactory = new LoggerFactory();
  }
  return _defaultFactory;
}

export function setDefaultFactory(factory: LoggerFactory): void {
  _defaultFactory = factory;
}

export function createLogger(name: string, options?: Omit<LoggerOptions, 'name' | 'transports'>): Logger {
  return getDefaultFactory().createLogger(name, options);
}

export function getLogger(name: string): Logger {
  return getDefaultFactory().getLogger(name);
}
