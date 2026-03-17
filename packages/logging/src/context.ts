/**
 * @stardust/logging - Async Context Tracking
 *
 * Uses Node.js AsyncLocalStorage to propagate logging context
 * through async call chains without explicit parameter passing.
 */

import { AsyncLocalStorage } from 'async_hooks';
import type { LogContext } from './types.js';

// ---------------------------------------------------------------------------
// Singleton store
// ---------------------------------------------------------------------------

const _store = new AsyncLocalStorage<LogContext>();

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Run `fn` with the given logging context active.
 * Any calls to `getContext()` within `fn` (or its callees) will return `context`.
 */
export function withContext<T>(context: LogContext, fn: () => T): T {
  const existing = _store.getStore();
  // Merge with existing context so child contexts inherit parent fields
  const merged: LogContext = existing ? { ...existing, ...context } : { ...context };
  return _store.run(merged, fn);
}

/**
 * Retrieve the current logging context, or an empty object if none is active.
 */
export function getContext(): LogContext {
  return _store.getStore() ?? {};
}

/**
 * Return the current request ID if set.
 */
export function getRequestId(): string | undefined {
  return _store.getStore()?.requestId;
}

/**
 * Return the current correlation ID if set.
 */
export function getCorrelationId(): string | undefined {
  return _store.getStore()?.correlationId;
}

/**
 * Add or update a single key in the current context.
 * Returns true if a context was active, false otherwise.
 */
export function setContextValue(key: string, value: unknown): boolean {
  const store = _store.getStore();
  if (!store) return false;
  store[key] = value;
  return true;
}

/**
 * Clear the current context by running fn with an empty context.
 */
export function withoutContext<T>(fn: () => T): T {
  return _store.run({}, fn);
}

// ---------------------------------------------------------------------------
// LogContext class - optional OOP wrapper
// ---------------------------------------------------------------------------

export class LogContextManager {
  private readonly _store = _store;

  withContext<T>(context: LogContext, fn: () => T): T {
    return withContext(context, fn);
  }

  getContext(): LogContext {
    return getContext();
  }

  getRequestId(): string | undefined {
    return getRequestId();
  }

  getCorrelationId(): string | undefined {
    return getCorrelationId();
  }
}
