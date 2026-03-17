/**
 * @stardust/http - Middleware Pipeline
 *
 * Composable middleware system for request processing.
 * Middlewares are async functions that can call `next()` to pass control.
 */

import type { Context } from './context.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * A middleware function.
 * Receives the request context and a `next` function to call the next middleware.
 */
export type Middleware = (ctx: Context, next: () => Promise<void>) => Promise<void>;

/**
 * A middleware with an optional name for debugging.
 */
export interface NamedMiddleware {
  name: string;
  fn: Middleware;
  /** Optional condition: only execute if this function returns true */
  condition?: (ctx: Context) => boolean;
}

// ---------------------------------------------------------------------------
// Compose helper
// ---------------------------------------------------------------------------

/**
 * Compose multiple middleware functions into a single middleware.
 * Execution is in order: first middleware wraps all subsequent ones.
 *
 * @example
 * const combined = compose([logMiddleware, authMiddleware, rateLimitMiddleware]);
 * await combined(ctx, next);
 */
export function compose(middlewares: Middleware[]): Middleware {
  return async function composedMiddleware(
    ctx: Context,
    next: () => Promise<void>,
  ): Promise<void> {
    let index = -1;

    async function dispatch(i: number): Promise<void> {
      if (i <= index) {
        throw new Error('next() called multiple times in middleware');
      }
      index = i;

      let fn: Middleware | (() => Promise<void>);
      if (i === middlewares.length) {
        fn = next;
      } else {
        fn = middlewares[i]!;
      }

      await fn(ctx as Context, () => dispatch(i + 1));
    }

    await dispatch(0);
  };
}

// ---------------------------------------------------------------------------
// MiddlewarePipeline
// ---------------------------------------------------------------------------

/**
 * A composable middleware pipeline.
 *
 * @example
 * const pipeline = new MiddlewarePipeline();
 * pipeline.use(logMiddleware);
 * pipeline.use(authMiddleware, { name: 'auth' });
 * await pipeline.execute(ctx);
 */
export class MiddlewarePipeline {
  private readonly _middlewares: NamedMiddleware[] = [];

  /**
   * Add a middleware to the pipeline.
   *
   * @param fn    - Middleware function
   * @param opts  - Optional name and condition
   */
  use(
    fn: Middleware,
    opts: { name?: string; condition?: (ctx: Context) => boolean } = {},
  ): this {
    this._middlewares.push({
      name: opts.name ?? fn.name ?? `middleware-${this._middlewares.length}`,
      fn,
      condition: opts.condition,
    });
    return this;
  }

  /**
   * Add a conditionally-applied middleware.
   * The middleware only runs when `condition(ctx)` returns `true`.
   */
  useIf(condition: (ctx: Context) => boolean, fn: Middleware, name?: string): this {
    return this.use(fn, { name, condition });
  }

  /**
   * Add a middleware that only runs on a specific path prefix.
   */
  useOn(pathPrefix: string, fn: Middleware, name?: string): this {
    return this.use(fn, {
      name: name ?? `${pathPrefix}:${fn.name || 'middleware'}`,
      condition: (ctx) => ctx.request.path.startsWith(pathPrefix),
    });
  }

  /**
   * Remove all middlewares from the pipeline.
   */
  clear(): this {
    this._middlewares.length = 0;
    return this;
  }

  /** Number of middlewares in the pipeline */
  get length(): number {
    return this._middlewares.length;
  }

  /** Names of all registered middlewares */
  get names(): string[] {
    return this._middlewares.map((m) => m.name);
  }

  /**
   * Execute the pipeline for the given context.
   * Calls each middleware in order; middlewares with `condition` are skipped if false.
   * `finalHandler` is called after all middlewares if provided.
   */
  async execute(ctx: Context, finalHandler?: () => Promise<void>): Promise<void> {
    const effectiveMiddlewares = this._middlewares.map(
      (named): Middleware =>
        named.condition
          ? async (c, next) => {
              if (named.condition!(c)) {
                await named.fn(c, next);
              } else {
                await next();
              }
            }
          : named.fn,
    );

    const composed = compose(effectiveMiddlewares);
    await composed(ctx, finalHandler ?? noop);
  }

  /**
   * Return a single composed Middleware function representing this pipeline.
   */
  middleware(): Middleware {
    return async (ctx: Context, next: () => Promise<void>) => {
      await this.execute(ctx, next);
    };
  }
}

// ---------------------------------------------------------------------------
// Error middleware wrapper
// ---------------------------------------------------------------------------

/**
 * Wrap a middleware to catch synchronous errors and convert them to
 * rejected promises (normalises error propagation).
 */
export function safeMiddleware(fn: Middleware): Middleware {
  return async (ctx: Context, next: () => Promise<void>): Promise<void> => {
    try {
      await fn(ctx, next);
    } catch (err) {
      throw err;
    }
  };
}

/**
 * Create an error-handling middleware.
 * The handler receives (err, ctx) and is invoked when any prior middleware throws.
 * Note: error handlers should be placed BEFORE the middleware that might throw,
 * wrapping it with try/catch internally, or placed via `MiddlewarePipeline.execute`
 * with error boundaries.
 */
export type ErrorMiddleware = (
  err: unknown,
  ctx: Context,
  next: () => Promise<void>,
) => Promise<void>;

// ---------------------------------------------------------------------------
// Noop
// ---------------------------------------------------------------------------

async function noop(): Promise<void> {
  // no-op final handler
}
