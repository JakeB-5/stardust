/**
 * @stardust/http - Error Handler Middleware
 *
 * Centralised error handling for the middleware pipeline.
 * Maps StardustError subclasses to HTTP status codes and formats
 * error responses consistently.
 */

import { StardustError } from '@stardust/core';
import type { Middleware } from './middleware.js';
import type { Context } from './context.js';
import { HttpError } from './context.js';
import type { ErrorHandlerOptions } from './types.js';

// ---------------------------------------------------------------------------
// Status code mapping for StardustError subclasses
// ---------------------------------------------------------------------------

const ERROR_CODE_TO_STATUS: Record<string, number> = {
  NOT_FOUND: 404,
  VALIDATION_ERROR: 422,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  CONFLICT: 409,
  TIMEOUT: 408,
  INTERNAL_ERROR: 500,
  CONFIG_ERROR: 500,
  CONTAINER_ERROR: 500,
  LIFECYCLE_ERROR: 500,
  MODULE_ERROR: 500,
  STARDUST_ERROR: 500,
};

function getStatusFromError(err: unknown): number {
  if (err instanceof HttpError) return err.statusCode;
  if (err instanceof StardustError) {
    return ERROR_CODE_TO_STATUS[err.code] ?? err.statusCode;
  }
  return 500;
}

// ---------------------------------------------------------------------------
// Error response format
// ---------------------------------------------------------------------------

interface ErrorResponse {
  error: {
    code: string;
    message: string;
    details?: unknown;
    stack?: string;
  };
}

function formatError(err: unknown, isDev: boolean): ErrorResponse {
  if (err instanceof HttpError) {
    return {
      error: {
        code: `HTTP_${err.statusCode}`,
        message: err.expose ? err.message : 'Internal Server Error',
        details: err.expose ? err.details : undefined,
        stack: isDev ? err.stack : undefined,
      },
    };
  }

  if (err instanceof StardustError) {
    const status = getStatusFromError(err);
    const isClientError = status < 500;
    return {
      error: {
        code: err.code,
        message: isClientError ? err.message : (isDev ? err.message : 'Internal Server Error'),
        details: isClientError ? err.details : (isDev ? err.details : undefined),
        stack: isDev ? err.stack : undefined,
      },
    };
  }

  if (err instanceof Error) {
    return {
      error: {
        code: 'INTERNAL_ERROR',
        message: isDev ? err.message : 'Internal Server Error',
        stack: isDev ? err.stack : undefined,
      },
    };
  }

  return {
    error: {
      code: 'INTERNAL_ERROR',
      message: isDev ? String(err) : 'Internal Server Error',
    },
  };
}

// ---------------------------------------------------------------------------
// Error handler middleware factory
// ---------------------------------------------------------------------------

/**
 * Create an error handling middleware.
 *
 * Place this middleware early in the pipeline so it wraps all subsequent
 * middlewares in a try/catch block.
 *
 * @example
 * app.use(errorHandler());
 * app.use(errorHandler({ includeStack: true, env: 'development' }));
 */
export function errorHandler(options: ErrorHandlerOptions = {}): Middleware {
  const env = options.env ?? (process.env['NODE_ENV'] as 'development' | 'production' | 'test') ?? 'development';
  const isDev = env === 'development' || env === 'test';
  const includeStack = options.includeStack ?? isDev;
  const logger = options.logger;
  const customFormatter = options.formatter;

  return async function errorHandlerMiddleware(
    ctx: Context,
    next: () => Promise<void>,
  ): Promise<void> {
    try {
      await next();
    } catch (err) {
      // Skip if response already sent
      if (ctx.responded) return;

      const status = getStatusFromError(err);

      // Log server errors
      if (status >= 500 && logger) {
        const message = err instanceof Error ? err.message : String(err);
        logger.error(`[${status}] ${ctx.method} ${ctx.path} - ${message}`, {
          method: ctx.method,
          path: ctx.path,
          status,
          error: err instanceof Error ? err.message : String(err),
          stack: err instanceof Error ? err.stack : undefined,
        });
      }

      // Format the response
      let body: Record<string, unknown>;
      if (customFormatter) {
        body = customFormatter(err instanceof Error ? err : new Error(String(err)), isDev);
      } else {
        const formatted = formatError(err, isDev && includeStack ? true : false);
        // Remove stack if not requested
        if (!includeStack && formatted.error.stack) {
          delete formatted.error.stack;
        }
        body = formatted as unknown as Record<string, unknown>;
      }

      ctx.response.status(status).json(body);
    }
  };
}

/**
 * Create a 404 Not Found handler middleware.
 * Place this at the end of the pipeline to catch unmatched routes.
 *
 * @example
 * app.use(notFoundHandler());
 */
export function notFoundHandler(): Middleware {
  return async function notFoundMiddleware(ctx: Context, _next: () => Promise<void>): Promise<void> {
    if (!ctx.responded) {
      ctx.response.status(404).json({
        error: {
          code: 'NOT_FOUND',
          message: `Cannot ${ctx.method} ${ctx.path}`,
        },
      });
    }
  };
}
