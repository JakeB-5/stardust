/**
 * @stardust/logging - Log Entry utilities
 */

import { hostname } from 'os';
import { LogLevel, LogLevelName, LOG_LEVEL_NAMES, type LogEntry } from './types.js';

export { LogLevel, LogLevelName, type LogEntry };

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const _hostname = hostname();

export function createLogEntry(
  level: LogLevel,
  message: string,
  name: string,
  data?: Record<string, unknown>,
  bindings?: Record<string, unknown>,
): LogEntry {
  const entry: LogEntry = {
    timestamp: new Date().toISOString(),
    level,
    levelName: LOG_LEVEL_NAMES[level],
    message,
    name,
    pid: process.pid,
    hostname: _hostname,
  };

  if (bindings && Object.keys(bindings).length > 0) {
    entry.bindings = bindings;
  }

  if (data && Object.keys(data).length > 0) {
    // Extract error separately if present
    if (data['err'] instanceof Error || data['error'] instanceof Error) {
      entry.error = (data['err'] as Error) ?? (data['error'] as Error);
    }
    entry.data = data;
  }

  return entry;
}

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

export function formatLogEntry(entry: LogEntry): string {
  const parts: string[] = [
    entry.timestamp,
    `[${entry.levelName.toUpperCase()}]`,
    `(${entry.name})`,
    entry.message,
  ];

  if (entry.bindings && Object.keys(entry.bindings).length > 0) {
    parts.push(JSON.stringify(entry.bindings));
  }

  if (entry.data && Object.keys(entry.data).length > 0) {
    parts.push(JSON.stringify(entry.data));
  }

  return parts.join(' ');
}

// ---------------------------------------------------------------------------
// Serialization
// ---------------------------------------------------------------------------

export function serializeError(err: Error): Record<string, unknown> {
  const obj: Record<string, unknown> = {
    type: err.constructor.name,
    message: err.message,
    stack: err.stack,
  };

  // Include any additional enumerable own-properties
  for (const key of Object.keys(err)) {
    if (!(key in obj)) {
      obj[key] = (err as unknown as Record<string, unknown>)[key];
    }
  }

  return obj;
}

export function serializeEntry(entry: LogEntry): Record<string, unknown> {
  const obj: Record<string, unknown> = {
    timestamp: entry.timestamp,
    level: entry.levelName,
    name: entry.name,
    pid: entry.pid,
    hostname: entry.hostname,
    message: entry.message,
  };

  if (entry.bindings && Object.keys(entry.bindings).length > 0) {
    Object.assign(obj, entry.bindings);
  }

  if (entry.data) {
    for (const [k, v] of Object.entries(entry.data)) {
      if (v instanceof Error) {
        obj[k] = serializeError(v);
      } else {
        obj[k] = v;
      }
    }
  }

  if (entry.error) {
    obj['err'] = serializeError(entry.error);
  }

  return obj;
}
