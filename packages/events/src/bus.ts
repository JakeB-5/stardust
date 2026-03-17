/**
 * @stardust/events - EventBus
 *
 * An extended TypedEventEmitter with wildcard pattern matching, priority-based
 * handler execution, and handler error isolation.
 */

import { TypedEventEmitter } from './emitter.js';
import type {
  EventMap,
  EventHandler,
  HandlerOptions,
  HandlerRecord,
  CompiledPattern,
} from './types.js';
import { HandlerPriority } from './types.js';
import { buildPatternRegex } from './event.js';

// ---------------------------------------------------------------------------
// Pattern handler record
// ---------------------------------------------------------------------------

interface PatternHandlerRecord {
  compiled: CompiledPattern;
  record: HandlerRecord;
}

// ---------------------------------------------------------------------------
// EventBus
// ---------------------------------------------------------------------------

/**
 * An event bus that extends TypedEventEmitter with:
 *  - `publish` / `subscribe` / `unsubscribe` aliases
 *  - Wildcard subscriptions (`user.*` matches `user.created`, `user.updated`)
 *  - Priority-based handler ordering
 *  - Handler error isolation (one failure doesn't stop others)
 *
 * @example
 * ```ts
 * const bus = new EventBus();
 * bus.subscribe('user.*', (data) => console.log(data));
 * bus.publish('user.created', { id: '1' });
 * ```
 */
export class EventBus<TMap extends EventMap = EventMap> extends TypedEventEmitter<TMap> {
  /** Singleton instance for global use. */
  private static _instance: EventBus | undefined;

  /** Pattern-based handler registrations. */
  private readonly _patternHandlers: PatternHandlerRecord[] = [];

  // ---------------------------------------------------------------------------
  // Singleton factory
  // ---------------------------------------------------------------------------

  /** Get or create the global singleton EventBus instance. */
  static getInstance<T extends EventMap = EventMap>(): EventBus<T> {
    if (!EventBus._instance) {
      EventBus._instance = new EventBus<T>();
    }
    return EventBus._instance as EventBus<T>;
  }

  /** Reset the singleton (useful for testing). */
  static resetInstance(): void {
    EventBus._instance = undefined;
  }

  // ---------------------------------------------------------------------------
  // Publish / Subscribe API (aliases)
  // ---------------------------------------------------------------------------

  /**
   * Publish an event on the bus.
   * Alias for `emit` that also dispatches to wildcard/pattern subscribers.
   */
  publish<K extends keyof TMap & string>(event: K, data: TMap[K]): boolean {
    // Dispatch to pattern subscribers first
    this._dispatchToPatterns(event, data);
    // Then emit to exact subscribers
    return this._emitIsolated(event, data);
  }

  /**
   * Subscribe to an exact event name or a glob pattern.
   *
   * If `event` contains a wildcard character (`*`), it is treated as a pattern.
   * Pattern examples: `user.*`, `*.created`, `order.*.updated`
   */
  subscribe<K extends keyof TMap & string>(
    event: K | string,
    handler: EventHandler<TMap[K]>,
    options: HandlerOptions = {},
  ): this {
    if (this._isPattern(event)) {
      this._addPatternHandler(event, handler as EventHandler, options);
    } else {
      this._addHandler(event, handler as EventHandler, { ...options, once: false });
    }
    return this;
  }

  /**
   * Subscribe once to an exact event name (pattern subscriptions are persistent).
   */
  subscribeOnce<K extends keyof TMap & string>(
    event: K,
    handler: EventHandler<TMap[K]>,
    options: Omit<HandlerOptions, 'once'> = {},
  ): this {
    return this._addHandler(event, handler as EventHandler, { ...options, once: true }) as this;
  }

  /**
   * Unsubscribe a handler from an exact event name or pattern.
   */
  unsubscribe<K extends keyof TMap & string>(
    event: K | string,
    handler: EventHandler<TMap[K]>,
  ): this {
    if (this._isPattern(event)) {
      this._removePatternHandler(event, handler as EventHandler);
    } else {
      this.off(event as K, handler);
    }
    return this;
  }

  // ---------------------------------------------------------------------------
  // Override emit to use isolated dispatch
  // ---------------------------------------------------------------------------

  override emit<K extends keyof TMap & string>(event: K, data: TMap[K]): boolean {
    this._dispatchToPatterns(event, data);
    return this._emitIsolated(event, data);
  }

  // ---------------------------------------------------------------------------
  // Pattern management
  // ---------------------------------------------------------------------------

  /** List all registered patterns. */
  patternNames(): string[] {
    return this._patternHandlers.map((p) => p.compiled.pattern);
  }

  /** Number of registered pattern handlers. */
  patternCount(): number {
    return this._patternHandlers.length;
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private _isPattern(event: string): boolean {
    return event.includes('*');
  }

  private _addPatternHandler(
    pattern: string,
    handler: EventHandler,
    options: HandlerOptions = {},
  ): void {
    const compiled: CompiledPattern = {
      pattern,
      regex: buildPatternRegex(pattern),
    };

    const record: HandlerRecord = {
      handler,
      priority: options.priority ?? HandlerPriority.NORMAL,
      once: options.once ?? false,
      timeout: options.timeout,
      id: Symbol(),
    };

    // Insert sorted by priority (descending)
    const insertAt = this._patternHandlers.findIndex(
      (p) => p.record.priority < record.priority,
    );
    if (insertAt === -1) {
      this._patternHandlers.push({ compiled, record });
    } else {
      this._patternHandlers.splice(insertAt, 0, { compiled, record });
    }
  }

  private _removePatternHandler(pattern: string, handler: EventHandler): void {
    const idx = this._patternHandlers.findIndex(
      (p) => p.compiled.pattern === pattern && p.record.handler === handler,
    );
    if (idx !== -1) {
      this._patternHandlers.splice(idx, 1);
    }
  }

  private _dispatchToPatterns<K extends keyof TMap & string>(event: K, data: TMap[K]): void {
    const toRemove: number[] = [];

    for (let i = 0; i < this._patternHandlers.length; i++) {
      const { compiled, record } = this._patternHandlers[i];
      if (!compiled.regex.test(event)) continue;

      if (record.once) {
        toRemove.push(i);
      }

      try {
        record.handler(data);
      } catch (err) {
        this._handleError(err, event, record);
      }
    }

    // Remove one-time pattern handlers in reverse order
    for (let i = toRemove.length - 1; i >= 0; i--) {
      this._patternHandlers.splice(toRemove[i], 1);
    }
  }

  /**
   * Emit to exact subscribers with error isolation: each handler is called
   * independently so one failure does not prevent others from running.
   */
  private _emitIsolated<K extends keyof TMap & string>(event: K, data: TMap[K]): boolean {
    const records = this._getHandlersCopy(event);
    if (records.length === 0) return false;

    for (const record of records) {
      if (record.once) {
        // Remove before invoking to avoid double-call if handler re-emits
        this.off(event, record.handler as EventHandler<TMap[K]>);
      }
      try {
        record.handler(data);
      } catch (err) {
        this._handleError(err, event, record);
      }
    }
    return true;
  }

  private _handleError(err: unknown, event: string, _record: HandlerRecord): void {
    // Emit to 'error' event listeners if any; otherwise log to console
    const errorListeners = this.listenerCount('error' as keyof TMap & string);
    if (errorListeners > 0) {
      // Use parent emit to avoid infinite isolation loop
      super.emit('error' as keyof TMap & string, { error: err, event } as TMap[keyof TMap & string]);
    } else {
      console.error(`[EventBus] Unhandled error in handler for event '${event}':`, err);
    }
  }
}

// ---------------------------------------------------------------------------
// Convenience factory
// ---------------------------------------------------------------------------

/**
 * Create a new scoped EventBus instance (not the global singleton).
 */
export function createEventBus<TMap extends EventMap = EventMap>(): EventBus<TMap> {
  return new EventBus<TMap>();
}
