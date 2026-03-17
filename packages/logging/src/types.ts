/**
 * @stardust/logging - Shared Types and Interfaces
 */

import type { IContainer } from '@stardust/core';

// ---------------------------------------------------------------------------
// Log Levels
// ---------------------------------------------------------------------------

export enum LogLevel {
  Trace = 0,
  Debug = 1,
  Info = 2,
  Warn = 3,
  Error = 4,
  Fatal = 5,
  Silent = 6,
}

export type LogLevelName = 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal' | 'silent';

export const LOG_LEVEL_NAMES: Record<LogLevel, LogLevelName> = {
  [LogLevel.Trace]: 'trace',
  [LogLevel.Debug]: 'debug',
  [LogLevel.Info]: 'info',
  [LogLevel.Warn]: 'warn',
  [LogLevel.Error]: 'error',
  [LogLevel.Fatal]: 'fatal',
  [LogLevel.Silent]: 'silent',
};

export const LOG_LEVEL_VALUES: Record<LogLevelName, LogLevel> = {
  trace: LogLevel.Trace,
  debug: LogLevel.Debug,
  info: LogLevel.Info,
  warn: LogLevel.Warn,
  error: LogLevel.Error,
  fatal: LogLevel.Fatal,
  silent: LogLevel.Silent,
};

// ---------------------------------------------------------------------------
// Log Entry
// ---------------------------------------------------------------------------

export interface LogEntry {
  /** ISO 8601 timestamp */
  timestamp: string;
  /** Numeric log level */
  level: LogLevel;
  /** Level name */
  levelName: LogLevelName;
  /** Log message */
  message: string;
  /** Additional structured data */
  data?: Record<string, unknown>;
  /** Logger name */
  name: string;
  /** Process ID */
  pid: number;
  /** Hostname */
  hostname: string;
  /** Inherited bindings from child logger */
  bindings?: Record<string, unknown>;
  /** Error object if present */
  error?: Error;
}

// ---------------------------------------------------------------------------
// Transport Types
// ---------------------------------------------------------------------------

export interface TransportOptions {
  /** Minimum level to log. Defaults to inherited logger level. */
  level?: LogLevelName;
  /** Custom formatter for this transport */
  formatter?: import('./formatters/formatter.js').Formatter;
}

// ---------------------------------------------------------------------------
// Formatter Types
// ---------------------------------------------------------------------------

export interface FormatterOptions {
  /** Whether to pretty-print output */
  pretty?: boolean;
  /** Timestamp format: 'iso' | 'unix' | 'locale' */
  timestampFormat?: 'iso' | 'unix' | 'locale';
  /** Whether to colorize output */
  colorize?: boolean;
}

// ---------------------------------------------------------------------------
// Logger Options
// ---------------------------------------------------------------------------

export interface LoggerOptions {
  /** Logger name */
  name?: string;
  /** Minimum log level */
  level?: LogLevelName;
  /** Transports to use */
  transports?: import('./transports/transport.js').Transport[];
  /** Default bindings merged into every log entry */
  bindings?: Record<string, unknown>;
  /** Whether to include pid and hostname */
  base?: Record<string, unknown> | null;
}

// ---------------------------------------------------------------------------
// Factory Options
// ---------------------------------------------------------------------------

export interface LoggerFactoryOptions {
  /** Default level for all loggers */
  defaultLevel?: LogLevelName;
  /** Global transports applied to all loggers */
  transports?: import('./transports/transport.js').Transport[];
  /** Container for DI integration */
  container?: IContainer;
}

// ---------------------------------------------------------------------------
// Context Types
// ---------------------------------------------------------------------------

export interface LogContext {
  /** Request ID for tracing */
  requestId?: string;
  /** Correlation ID for distributed tracing */
  correlationId?: string;
  /** Additional context fields */
  [key: string]: unknown;
}

// ---------------------------------------------------------------------------
// Middleware Types
// ---------------------------------------------------------------------------

export interface RequestLoggerOptions {
  /** Logger instance to use */
  logger?: import('./logger.js').Logger;
  /** Headers to include in log (allowlist) */
  includeHeaders?: string[];
  /** Whether to log request body */
  logBody?: boolean;
  /** Max body size in bytes to log */
  maxBodySize?: number;
  /** Fields to redact from headers/body */
  redactFields?: string[];
  /** Custom message template */
  messageTemplate?: string;
}

export interface RequestLogData {
  method: string;
  url: string;
  statusCode?: number;
  duration?: number;
  headers?: Record<string, string>;
  body?: unknown;
  contentLength?: number;
}

// ---------------------------------------------------------------------------
// Redaction Types
// ---------------------------------------------------------------------------

export interface RedactionOptions {
  /** Replacement string. Defaults to '[REDACTED]' */
  replacement?: string;
  /** Additional field name patterns to redact */
  additionalPatterns?: RegExp[];
  /** Whether to redact deeply nested fields */
  deep?: boolean;
}
