/**
 * @stardust/events - Event Middleware Pipeline
 *
 * Composable middleware for enriching, filtering, logging, validating,
 * deduplicating, and retrying event handler execution.
 */

import type { EventMiddleware, MiddlewareContext } from './types.js';

export type { EventMiddleware, MiddlewareContext };

// ---------------------------------------------------------------------------
// Middleware pipeline runner
// ---------------------------------------------------------------------------

/**
 * Run a stack of middleware functions around a final handler.
 * Works like Express/Koa middleware: each function calls `next()` to
 * pass control to the next layer.
 */
export async function runMiddlewarePipeline<T = unknown>(
  ctx: MiddlewareContext<T>,
  middleware: EventMiddleware<T>[],
  final: (ctx: MiddlewareContext<T>) => Promise<void>,
): Promise<void> {
  let index = 0;

  const dispatch = async (): Promise<void> => {
    if (ctx.cancelled) return;

    if (index < middleware.length) {
      const mw = middleware[index++];
      await mw(ctx, dispatch);
    } else {
      await final(ctx);
    }
  };

  await dispatch();
}

// ---------------------------------------------------------------------------
// Middleware builder
// ---------------------------------------------------------------------------

/**
 * A composable middleware chain builder.
 *
 * @example
 * ```ts
 * const pipeline = new MiddlewarePipeline<MyEventMap>();
 * pipeline.use(loggingMiddleware());
 * pipeline.use(validationMiddleware((name, data) => !!data));
 * await pipeline.run('user.created', data, async (ctx) => { handleEvent(ctx.data); });
 * ```
 */
export class MiddlewarePipeline<_TMap = unknown> {
  private readonly stack: EventMiddleware[] = [];

  /**
   * Add a middleware to the pipeline (appended in order).
   */
  use(middleware: EventMiddleware): this {
    this.stack.push(middleware);
    return this;
  }

  /**
   * Remove a previously added middleware.
   */
  remove(middleware: EventMiddleware): this {
    const idx = this.stack.indexOf(middleware);
    if (idx !== -1) this.stack.splice(idx, 1);
    return this;
  }

  /**
   * Run the pipeline for a given event, passing through all middleware.
   */
  async run<T = unknown>(
    eventName: string,
    data: T,
    final: (ctx: MiddlewareContext<T>) => Promise<void>,
  ): Promise<void> {
    const ctx: MiddlewareContext<T> = {
      eventName,
      data,
      metadata: {},
      cancelled: false,
    };

    await runMiddlewarePipeline(ctx, this.stack as EventMiddleware<T>[], final);
  }

  /** Number of middleware layers in the pipeline. */
  get size(): number {
    return this.stack.length;
  }
}

// ---------------------------------------------------------------------------
// Built-in middleware factories
// ---------------------------------------------------------------------------

/**
 * Logging middleware — logs every event that passes through the pipeline.
 *
 * @param logger - Optional logger object; defaults to console.
 */
export function loggingMiddleware(
  logger: { info: (msg: string, data?: unknown) => void } = console,
): EventMiddleware {
  return async (ctx, next) => {
    const start = Date.now();
    logger.info(`[events] → ${ctx.eventName}`, ctx.data);

    await next();

    const duration = Date.now() - start;
    if (ctx.cancelled) {
      logger.info(`[events] ✗ ${ctx.eventName} cancelled (${duration}ms)`);
    } else {
      logger.info(`[events] ✓ ${ctx.eventName} completed (${duration}ms)`);
    }
  };
}

/**
 * Validation middleware — runs a predicate against the event data.
 * Cancels the pipeline if the predicate returns false.
 *
 * @param validate - Function that returns true if the event is valid.
 * @param onInvalid - Optional callback invoked on validation failure.
 */
export function validationMiddleware<T = unknown>(
  validate: (eventName: string, data: T) => boolean | Promise<boolean>,
  onInvalid?: (ctx: MiddlewareContext<T>) => void,
): EventMiddleware<T> {
  return async (ctx, next) => {
    const valid = await validate(ctx.eventName, ctx.data);
    if (!valid) {
      ctx.cancelled = true;
      onInvalid?.(ctx);
      return;
    }
    await next();
  };
}

/**
 * Retry middleware — retries the remaining pipeline on failure.
 *
 * @param maxRetries - Number of retry attempts (default 3).
 * @param delayMs    - Delay between retries in ms (default 0).
 * @param onRetry    - Optional callback called before each retry.
 */
export function retryMiddleware(
  maxRetries = 3,
  delayMs = 0,
  onRetry?: (attempt: number, error: Error, eventName: string) => void,
): EventMiddleware {
  return async (ctx, next) => {
    let lastError: Error | undefined;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        await next();
        return; // success
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));

        if (attempt < maxRetries) {
          onRetry?.(attempt + 1, lastError, ctx.eventName);
          if (delayMs > 0) {
            await new Promise((r) => setTimeout(r, delayMs));
          }
        }
      }
    }

    throw lastError;
  };
}

/**
 * Deduplication middleware — prevents the same event from being processed
 * more than once within a given time window.
 *
 * Deduplication key defaults to `eventName + JSON.stringify(data)`.
 * The seen-set is automatically pruned after `windowMs` milliseconds.
 *
 * @param windowMs       - How long to remember seen events (default 60 000).
 * @param keyFn          - Custom function to derive a dedup key.
 */
export function deduplicationMiddleware<T = unknown>(
  windowMs = 60_000,
  keyFn?: (eventName: string, data: T) => string,
): EventMiddleware<T> {
  const seen = new Map<string, number>();

  return async (ctx, next) => {
    // Prune expired entries
    const now = Date.now();
    for (const [key, ts] of seen) {
      if (now - ts > windowMs) seen.delete(key);
    }

    const key = keyFn
      ? keyFn(ctx.eventName, ctx.data)
      : `${ctx.eventName}::${JSON.stringify(ctx.data)}`;

    if (seen.has(key)) {
      ctx.cancelled = true;
      return;
    }

    seen.set(key, now);
    await next();
  };
}

/**
 * Enrichment middleware — merges additional metadata into the event context.
 *
 * @param enrich - Function that returns extra metadata to merge in.
 */
export function enrichmentMiddleware<T = unknown>(
  enrich: (ctx: MiddlewareContext<T>) => Record<string, unknown> | Promise<Record<string, unknown>>,
): EventMiddleware<T> {
  return async (ctx, next) => {
    const extra = await enrich(ctx);
    Object.assign(ctx.metadata, extra);
    await next();
  };
}

/**
 * Timeout middleware — cancels the pipeline if the remaining chain exceeds
 * the given timeout.
 *
 * @param ms - Maximum duration in milliseconds.
 */
export function timeoutMiddleware(ms: number): EventMiddleware {
  return async (ctx, next) => {
    let timer: ReturnType<typeof setTimeout> | undefined;

    const timeoutPromise = new Promise<void>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error(`Event '${ctx.eventName}' middleware pipeline timed out after ${ms}ms`));
      }, ms);
    });

    try {
      await Promise.race([next(), timeoutPromise]);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  };
}

/**
 * Error-boundary middleware — catches errors thrown by downstream middleware/handlers,
 * optionally calling a recovery function instead of propagating.
 *
 * @param onError - Called with the error. Return true to suppress re-throw.
 */
export function errorBoundaryMiddleware<T = unknown>(
  onError: (err: Error, ctx: MiddlewareContext<T>) => boolean | void | Promise<boolean | void>,
): EventMiddleware<T> {
  return async (ctx, next) => {
    try {
      await next();
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      const suppress = await onError(error, ctx);
      if (!suppress) throw error;
    }
  };
}
