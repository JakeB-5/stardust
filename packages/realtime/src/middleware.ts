/**
 * @stardust/realtime - WebSocket Middleware
 *
 * A composable middleware pipeline for WebSocket messages.
 * Includes built-in: authentication, rate limiting, and logging.
 */

import type { Logger } from '@stardust/logging';
import type { ConnectionId, ConnectionMetadata, WsMiddlewareContext, WsMiddlewareNext, WsMiddlewareHandler, ProtocolMessage } from './types.js';

// ---------------------------------------------------------------------------
// Pipeline
// ---------------------------------------------------------------------------

/**
 * WsMiddlewarePipeline executes a stack of WsMiddlewareHandlers in order,
 * each passing control to the next via `next()`.
 */
export class WsMiddlewarePipeline {
  private readonly _handlers: WsMiddlewareHandler[] = [];

  /**
   * Append a middleware handler to the end of the pipeline.
   */
  use(handler: WsMiddlewareHandler): this {
    this._handlers.push(handler);
    return this;
  }

  /**
   * Execute the pipeline for a given context.
   * If all handlers call next(), `finalHandler` is invoked last.
   */
  async execute(
    ctx: WsMiddlewareContext,
    finalHandler: () => Promise<void> | void,
  ): Promise<void> {
    let index = -1;

    const dispatch = async (i: number): Promise<void> => {
      if (i <= index) throw new Error('next() called multiple times');
      index = i;

      const handler = i < this._handlers.length ? this._handlers[i] : undefined;

      if (handler) {
        await handler(ctx, () => dispatch(i + 1));
      } else {
        await finalHandler();
      }
    };

    await dispatch(0);
  }
}

// ---------------------------------------------------------------------------
// Built-in middleware: authentication
// ---------------------------------------------------------------------------

export interface AuthMiddlewareOptions {
  /**
   * Verify a connection and return true to allow or false to deny.
   * Receives connection metadata so the verifier can inspect userId, tokens, etc.
   */
  verify: (
    connectionId: ConnectionId,
    metadata: ConnectionMetadata,
    message: ProtocolMessage,
  ) => boolean | Promise<boolean>;

  /**
   * Optional: only apply auth to these message types.
   * If omitted, all messages are checked.
   */
  applyToTypes?: ProtocolMessage['type'][];
}

/**
 * Authentication middleware.
 * Drops messages (sends an error frame) if the verifier returns false.
 */
export function createAuthMiddleware(options: AuthMiddlewareOptions): WsMiddlewareHandler {
  return async (ctx, next) => {
    const { applyToTypes } = options;
    const messageType = ctx.message.type;

    // Skip auth for ping/pong
    if (messageType === 'ping' || messageType === 'pong') {
      return next();
    }

    if (applyToTypes && !applyToTypes.includes(messageType)) {
      return next();
    }

    const allowed = await options.verify(
      ctx.connection.id,
      ctx.connection.metadata,
      ctx.message,
    );

    if (!allowed) {
      // We cannot send frames directly from middleware — emit a sentinel so
      // the server layer can send the error. We mutate the context to signal denial.
      (ctx as WsMiddlewareContext & { _denied?: boolean })._denied = true;
      return; // do not call next()
    }

    return next();
  };
}

// ---------------------------------------------------------------------------
// Built-in middleware: rate limiting
// ---------------------------------------------------------------------------

export interface RateLimitMiddlewareOptions {
  /** Max messages per window per connection. */
  maxMessages: number;
  /** Window duration in milliseconds. Default: 1000 (1 second). */
  windowMs?: number;
  /**
   * Called when rate limit is exceeded.
   * Return true to allow the message anyway; false to drop it (default).
   */
  onExceeded?: (connectionId: ConnectionId, count: number) => boolean | Promise<boolean>;
}

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

/**
 * Rate-limiting middleware.
 * Tracks per-connection message counts in a sliding fixed window.
 */
export function createRateLimitMiddleware(options: RateLimitMiddlewareOptions): WsMiddlewareHandler {
  const windowMs = options.windowMs ?? 1000;
  const buckets = new Map<ConnectionId, RateLimitBucket>();

  return async (ctx, next) => {
    const { id } = ctx.connection;
    const now = Date.now();

    let bucket = buckets.get(id);

    if (!bucket || now >= bucket.resetAt) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(id, bucket);
    }

    bucket.count++;

    if (bucket.count > options.maxMessages) {
      if (options.onExceeded) {
        const allow = await options.onExceeded(id, bucket.count);
        if (allow) return next();
      }
      // Drop the message — do not call next()
      (ctx as WsMiddlewareContext & { _rateLimited?: boolean })._rateLimited = true;
      return;
    }

    return next();
  };
}

// ---------------------------------------------------------------------------
// Built-in middleware: logging
// ---------------------------------------------------------------------------

export interface LoggingMiddlewareOptions {
  logger: Logger;
  /** Log level for each message. Default: 'debug' */
  level?: 'trace' | 'debug' | 'info';
  /** Whether to log the full message body. Default: false */
  logBody?: boolean;
}

/**
 * Logging middleware.
 * Records each incoming WebSocket message with connection context.
 */
export function createLoggingMiddleware(options: LoggingMiddlewareOptions): WsMiddlewareHandler {
  const level = options.level ?? 'debug';
  const logBody = options.logBody ?? false;

  return async (ctx, next) => {
    const start = Date.now();

    await next();

    const duration = Date.now() - start;
    const logData: Record<string, unknown> = {
      connectionId: ctx.connection.id,
      type: ctx.message.type,
      channel: ctx.message.channel,
      room: ctx.message.room,
      durationMs: duration,
    };

    if (logBody) {
      logData['data'] = ctx.message.data;
    }

    options.logger[level]('ws message', logData);
  };
}

// ---------------------------------------------------------------------------
// Compose helper
// ---------------------------------------------------------------------------

/**
 * Compose multiple middleware handlers into a single handler.
 */
export function composeMiddleware(...handlers: WsMiddlewareHandler[]): WsMiddlewareHandler {
  return async (ctx, next) => {
    const pipeline = new WsMiddlewarePipeline();
    for (const h of handlers) pipeline.use(h);
    await pipeline.execute(ctx, next);
  };
}
