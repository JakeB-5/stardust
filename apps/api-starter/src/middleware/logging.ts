/**
 * api-starter - Request Logger Middleware
 *
 * Logs incoming requests and outgoing responses with timing,
 * using @stardust/logging.
 */

import type { Middleware } from '@stardust/http';
import type { Logger } from '@stardust/logging';

// Headers that should be redacted in logs
const SENSITIVE_HEADERS = new Set([
  'authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'x-auth-token',
]);

function redactHeaders(headers: Record<string, string | string[] | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    out[key] = SENSITIVE_HEADERS.has(key.toLowerCase())
      ? '[REDACTED]'
      : Array.isArray(value) ? value.join(', ') : (value ?? '');
  }
  return out;
}

export function requestLogger(logger: Logger): Middleware {
  return async (ctx, next) => {
    const start = Date.now();
    const requestId = crypto.randomUUID().slice(0, 8);

    // Assign request ID for tracing
    (ctx as typeof ctx & { requestId: string }).requestId = requestId;

    const isDev = process.env.NODE_ENV !== 'production';

    logger.info('Incoming request', {
      requestId,
      method: ctx.method,
      path: ctx.path,
      query: Object.keys(ctx.query ?? {}).length > 0 ? ctx.query : undefined,
      headers: isDev ? redactHeaders(ctx.headers as Record<string, string>) : undefined,
      userAgent: ctx.headers['user-agent'],
      ip: ctx.headers['x-forwarded-for'] ?? ctx.headers['x-real-ip'],
    });

    try {
      await next();
    } finally {
      const durationMs = Date.now() - start;
      const statusCode = ctx.statusCode ?? 200;

      const logFn = statusCode >= 500
        ? logger.error.bind(logger)
        : statusCode >= 400
          ? logger.warn.bind(logger)
          : logger.info.bind(logger);

      logFn('Request completed', {
        requestId,
        method: ctx.method,
        path: ctx.path,
        statusCode,
        durationMs,
      });
    }
  };
}

/**
 * Middleware that adds a unique request ID header to responses.
 */
export function requestId(): Middleware {
  return async (ctx, next) => {
    const id = crypto.randomUUID();
    ctx.setHeader('x-request-id', id);
    await next();
  };
}

/**
 * Middleware to add security-related headers.
 */
export function securityHeaders(): Middleware {
  return async (ctx, next) => {
    ctx.setHeader('x-content-type-options', 'nosniff');
    ctx.setHeader('x-frame-options', 'DENY');
    ctx.setHeader('x-xss-protection', '1; mode=block');
    ctx.setHeader('referrer-policy', 'strict-origin-when-cross-origin');
    await next();
  };
}
