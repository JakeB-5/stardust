/**
 * @stardust/events - AsyncEventEmitter
 *
 * An event emitter where all handlers are async, supporting sequential and
 * parallel emission with timeout and aggregate error collection.
 */

import type { EventMap, AsyncEventHandler, HandlerOptions, HandlerRecord } from './types.js';
import { HandlerPriority, AggregateHandlerError, HandlerTimeoutError } from './types.js';

// ---------------------------------------------------------------------------
// Internal timeout wrapper
// ---------------------------------------------------------------------------

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  eventName: string,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new HandlerTimeoutError(eventName, ms));
    }, ms);

    promise.then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); },
    );
  });
}

// ---------------------------------------------------------------------------
// AsyncEventEmitter
// ---------------------------------------------------------------------------

/**
 * An event emitter where handlers are async functions.
 *
 * Supports three emission strategies:
 *  - `emitSerial`   – handlers run one after another (default for `emitAsync`)
 *  - `emitParallel` – handlers run concurrently via Promise.allSettled
 *  - `emitAsync`    – alias for `emitSerial`
 *
 * Individual handler timeouts are supported via `HandlerOptions.timeout`.
 * Errors from parallel handlers are collected into an `AggregateHandlerError`.
 *
 * @example
 * ```ts
 * interface MyEvents { 'data': { value: number } }
 * const emitter = new AsyncEventEmitter<MyEvents>();
 * emitter.on('data', async ({ value }) => { await process(value); });
 * await emitter.emitAsync('data', { value: 42 });
 * ```
 */
export class AsyncEventEmitter<TMap extends EventMap = EventMap> {
  private readonly _handlers = new Map<string, HandlerRecord<unknown>[]>();
  private _maxListeners = 10;

  // ---------------------------------------------------------------------------
  // Configuration
  // ---------------------------------------------------------------------------

  setMaxListeners(n: number): this {
    this._maxListeners = n;
    return this;
  }

  getMaxListeners(): number {
    return this._maxListeners;
  }

  // ---------------------------------------------------------------------------
  // Subscription
  // ---------------------------------------------------------------------------

  /**
   * Subscribe to an event with an async handler.
   */
  on<K extends keyof TMap & string>(
    event: K,
    handler: AsyncEventHandler<TMap[K]>,
    options: Omit<HandlerOptions, 'once'> = {},
  ): this {
    return this._addHandler(event, handler as AsyncEventHandler, { ...options, once: false });
  }

  /**
   * Subscribe once to an event with an async handler.
   */
  once<K extends keyof TMap & string>(
    event: K,
    handler: AsyncEventHandler<TMap[K]>,
    options: Omit<HandlerOptions, 'once'> = {},
  ): this {
    return this._addHandler(event, handler as AsyncEventHandler, { ...options, once: true });
  }

  /**
   * Unsubscribe a handler.
   */
  off<K extends keyof TMap & string>(
    event: K,
    handler: AsyncEventHandler<TMap[K]>,
  ): this {
    const records = this._handlers.get(event);
    if (!records) return this;
    const idx = records.findIndex((r) => r.handler === (handler as AsyncEventHandler));
    if (idx !== -1) {
      records.splice(idx, 1);
      if (records.length === 0) this._handlers.delete(event);
    }
    return this;
  }

  /**
   * Remove all listeners, optionally for a specific event.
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
  // Emission
  // ---------------------------------------------------------------------------

  /**
   * Emit an event and await all handlers sequentially.
   * Alias for `emitSerial`.
   *
   * @throws the first error encountered (subsequent handlers still run).
   */
  async emitAsync<K extends keyof TMap & string>(event: K, data: TMap[K]): Promise<void> {
    return this.emitSerial(event, data);
  }

  /**
   * Emit an event and await all handlers one after another.
   * If any handler throws, execution continues for remaining handlers,
   * and the first error is re-thrown after all handlers complete.
   */
  async emitSerial<K extends keyof TMap & string>(event: K, data: TMap[K]): Promise<void> {
    const records = this._getHandlersCopy(event);
    if (records.length === 0) return;

    let firstError: Error | undefined;

    for (const record of records) {
      if (record.once) {
        this._removeById(event, record.id);
      }
      try {
        let p = Promise.resolve(record.handler(data));
        if (record.timeout !== undefined) {
          p = withTimeout(p, record.timeout, event);
        }
        await p;
      } catch (err) {
        if (!firstError) {
          firstError = err instanceof Error ? err : new Error(String(err));
        }
      }
    }

    if (firstError) throw firstError;
  }

  /**
   * Emit an event and await all handlers in parallel (Promise.allSettled).
   * All errors are collected into an `AggregateHandlerError`.
   *
   * @throws AggregateHandlerError if any handlers fail.
   */
  async emitParallel<K extends keyof TMap & string>(event: K, data: TMap[K]): Promise<void> {
    const records = this._getHandlersCopy(event);
    if (records.length === 0) return;

    // Remove once-handlers before invoking
    for (const record of records) {
      if (record.once) {
        this._removeById(event, record.id);
      }
    }

    const promises = records.map((record) => {
      let p = Promise.resolve(record.handler(data));
      if (record.timeout !== undefined) {
        p = withTimeout(p, record.timeout, event);
      }
      return p;
    });

    const results = await Promise.allSettled(promises);

    const errors: Error[] = [];
    for (const result of results) {
      if (result.status === 'rejected') {
        errors.push(
          result.reason instanceof Error
            ? result.reason
            : new Error(String(result.reason)),
        );
      }
    }

    if (errors.length > 0) {
      throw new AggregateHandlerError(event, errors);
    }
  }

  // ---------------------------------------------------------------------------
  // Promise-based wait
  // ---------------------------------------------------------------------------

  /**
   * Return a Promise that resolves on the next emission of the given event.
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

      const handler = async (data: TMap[K]) => {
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
  // Introspection
  // ---------------------------------------------------------------------------

  listenerCount<K extends keyof TMap & string>(event: K): number {
    return this._handlers.get(event)?.length ?? 0;
  }

  eventNames(): Array<keyof TMap & string> {
    return Array.from(this._handlers.keys()) as Array<keyof TMap & string>;
  }

  listeners<K extends keyof TMap & string>(event: K): Array<AsyncEventHandler<TMap[K]>> {
    const records = this._handlers.get(event) ?? [];
    return records.map((r) => r.handler as AsyncEventHandler<TMap[K]>);
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private _addHandler(
    event: string,
    handler: AsyncEventHandler,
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

    const insertAt = records.findIndex((r) => r.priority < priority);
    if (insertAt === -1) {
      records.push(record);
    } else {
      records.splice(insertAt, 0, record);
    }

    if (this._maxListeners > 0 && records.length > this._maxListeners) {
      console.warn(
        `[AsyncEventEmitter] Possible memory leak: ${records.length} listeners ` +
        `registered for event '${event}'.`,
      );
    }

    return this;
  }

  private _getHandlersCopy(event: string): HandlerRecord[] {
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
}
