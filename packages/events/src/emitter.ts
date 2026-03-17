/**
 * @stardust/events - TypedEventEmitter
 *
 * A type-safe event emitter with memory-leak detection and promise-based
 * waitFor support. No external dependencies.
 */

import type { EventMap, EventHandler, HandlerOptions, HandlerRecord } from './types.js';
import { HandlerPriority } from './types.js';

// ---------------------------------------------------------------------------
// Default configuration
// ---------------------------------------------------------------------------

const DEFAULT_MAX_LISTENERS = 10;

// ---------------------------------------------------------------------------
// TypedEventEmitter
// ---------------------------------------------------------------------------

/**
 * A strongly-typed event emitter.
 *
 * @typeParam TMap - An object type mapping event names to their payload types.
 *
 * @example
 * ```ts
 * interface AppEvents {
 *   'user:created': { id: string; name: string };
 *   'user:deleted': { id: string };
 * }
 *
 * const emitter = new TypedEventEmitter<AppEvents>();
 * emitter.on('user:created', ({ id, name }) => console.log(id, name));
 * emitter.emit('user:created', { id: '1', name: 'Alice' });
 * ```
 */
export class TypedEventEmitter<TMap extends EventMap = EventMap> {
  private readonly _handlers = new Map<string, HandlerRecord[]>();
  private _maxListeners = DEFAULT_MAX_LISTENERS;

  // ---------------------------------------------------------------------------
  // Configuration
  // ---------------------------------------------------------------------------

  /**
   * Set the maximum number of listeners per event before a warning is emitted.
   * Pass 0 for unlimited.
   */
  setMaxListeners(n: number): this {
    this._maxListeners = n;
    return this;
  }

  /** Current max-listeners threshold. */
  getMaxListeners(): number {
    return this._maxListeners;
  }

  // ---------------------------------------------------------------------------
  // Subscription
  // ---------------------------------------------------------------------------

  /**
   * Subscribe to an event.
   */
  on<K extends keyof TMap & string>(
    event: K,
    handler: EventHandler<TMap[K]>,
    options: Omit<HandlerOptions, 'once'> = {},
  ): this {
    return this._addHandler(event, handler as EventHandler, { ...options, once: false });
  }

  /**
   * Subscribe to an event, auto-unsubscribing after the first emission.
   */
  once<K extends keyof TMap & string>(
    event: K,
    handler: EventHandler<TMap[K]>,
    options: Omit<HandlerOptions, 'once'> = {},
  ): this {
    return this._addHandler(event, handler as EventHandler, { ...options, once: true });
  }

  /**
   * Unsubscribe a specific handler from an event.
   */
  off<K extends keyof TMap & string>(
    event: K,
    handler: EventHandler<TMap[K]>,
  ): this {
    const records = this._handlers.get(event);
    if (!records) return this;

    const idx = records.findIndex((r) => r.handler === (handler as EventHandler));
    if (idx !== -1) {
      records.splice(idx, 1);
      if (records.length === 0) {
        this._handlers.delete(event);
      }
    }
    return this;
  }

  /**
   * Remove all listeners for a specific event, or all listeners if no event
   * is provided.
   */
  removeAllListeners<K extends keyof TMap & string>(event?: K): this {
    if (event === undefined) {
      this._handlers.clear();
    } else {
      this._handlers.delete(event);
    }
    return this;
  }

  // ---------------------------------------------------------------------------
  // Emit
  // ---------------------------------------------------------------------------

  /**
   * Emit an event, invoking all registered handlers synchronously.
   * Returns true if at least one handler was called.
   */
  emit<K extends keyof TMap & string>(event: K, data: TMap[K]): boolean {
    const records = this._getHandlersCopy(event);
    if (records.length === 0) return false;

    for (const record of records) {
      if (record.once) {
        this._removeById(event, record.id);
      }
      try {
        record.handler(data);
      } catch (err) {
        // Surface errors via the special 'error' event to avoid silent swallowing
        if (event !== 'error') {
          this._dispatchError(err, event);
        } else {
          throw err;
        }
      }
    }
    return true;
  }

  // ---------------------------------------------------------------------------
  // Introspection
  // ---------------------------------------------------------------------------

  /**
   * Return the number of listeners registered for the given event.
   */
  listenerCount<K extends keyof TMap & string>(event: K): number {
    return this._handlers.get(event)?.length ?? 0;
  }

  /**
   * Return an array of event names that have at least one listener.
   */
  eventNames(): Array<keyof TMap & string> {
    return Array.from(this._handlers.keys()) as Array<keyof TMap & string>;
  }

  /**
   * Return a copy of the handler functions registered for an event.
   */
  listeners<K extends keyof TMap & string>(event: K): Array<EventHandler<TMap[K]>> {
    const records = this._handlers.get(event) ?? [];
    return records.map((r) => r.handler as EventHandler<TMap[K]>);
  }

  // ---------------------------------------------------------------------------
  // Promise-based wait
  // ---------------------------------------------------------------------------

  /**
   * Return a Promise that resolves with the next emitted data for the given
   * event. If `timeoutMs` is provided and the event is not emitted within that
   * time, the promise rejects with a TimeoutError.
   */
  waitFor<K extends keyof TMap & string>(
    event: K,
    timeoutMs?: number,
  ): Promise<TMap[K]> {
    return new Promise<TMap[K]>((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | undefined;

      const cleanup = () => {
        if (timer !== undefined) clearTimeout(timer);
      };

      const handler = (data: TMap[K]) => {
        cleanup();
        resolve(data);
      };

      this.once(event, handler);

      if (timeoutMs !== undefined && timeoutMs > 0) {
        timer = setTimeout(() => {
          this.off(event, handler);
          reject(new Error(`waitFor('${event}') timed out after ${timeoutMs}ms`));
        }, timeoutMs);
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Internal helpers
  // ---------------------------------------------------------------------------

  protected _addHandler(
    event: string,
    handler: EventHandler,
    options: HandlerOptions = {},
  ): this {
    const priority = options.priority ?? HandlerPriority.NORMAL;
    const once = options.once ?? false;

    const record: HandlerRecord = {
      handler,
      priority,
      once,
      timeout: options.timeout,
      id: Symbol(),
    };

    let records = this._handlers.get(event);
    if (!records) {
      records = [];
      this._handlers.set(event, records);
    }

    // Insert in priority order (higher priority = earlier index)
    const insertAt = records.findIndex((r) => r.priority < priority);
    if (insertAt === -1) {
      records.push(record);
    } else {
      records.splice(insertAt, 0, record);
    }

    // Memory leak warning
    if (
      this._maxListeners > 0 &&
      records.length > this._maxListeners
    ) {
      console.warn(
        `[TypedEventEmitter] Possible memory leak: ${records.length} listeners ` +
        `registered for event '${event}'. Use setMaxListeners() to increase the limit.`,
      );
    }

    return this;
  }

  protected _getHandlersCopy(event: string): HandlerRecord[] {
    return [...(this._handlers.get(event) ?? [])];
  }

  private _removeById(event: string, id: symbol): void {
    const records = this._handlers.get(event);
    if (!records) return;
    const idx = records.findIndex((r) => r.id === id);
    if (idx !== -1) {
      records.splice(idx, 1);
      if (records.length === 0) this._handlers.delete(event);
    }
  }

  private _dispatchError(err: unknown, sourceEvent: string): void {
    const errorRecords = this._handlers.get('error');
    if (errorRecords && errorRecords.length > 0) {
      for (const r of errorRecords) {
        try {
          r.handler({ error: err, event: sourceEvent });
        } catch {
          // Swallow errors in error handlers to avoid infinite recursion
        }
      }
    } else {
      // No error listener — rethrow so it's not silently swallowed
      throw err;
    }
  }
}
