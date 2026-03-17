/**
 * api-starter - Error Handler Middleware
 *
 * Catches all errors thrown by route handlers and formats
 * them into consistent JSON error responses.
 */

import type { ErrorMiddleware } from '@stardust/http';
import type { Logger } from '@stardust/logging';

export interface ApiError extends Error {
  statusCode?: number;
  code?: string;
  details?: unknown;
}

export function errorHandler(logger: Logger): ErrorMiddleware {
  return async (err: unknown, ctx, next) => {
    const error = err as ApiError;

    // Determine status code
    let statusCode = error.statusCode ?? 500;
    let message = error.message ?? 'Internal server error';
    let code = error.code ?? 'INTERNAL_ERROR';

    // Handle specific known error types
    if (error.name === 'ValidationError') {
      statusCode = 422;
      code = 'VALIDATION_ERROR';
    } else if (error.name === 'NotFoundError') {
      statusCode = 404;
      code = 'NOT_FOUND';
    } else if (error.name === 'UnauthorizedError') {
      statusCode = 401;
      code = 'UNAUTHORIZED';
    } else if (error.name === 'ForbiddenError') {
      statusCode = 403;
      code = 'FORBIDDEN';
    } else if (error.name === 'ConflictError') {
      statusCode = 409;
      code = 'CONFLICT';
    } else if (error.name === 'SyntaxError' && message.includes('JSON')) {
      statusCode = 400;
      code = 'INVALID_JSON';
      message = 'Request body contains invalid JSON';
    }

    // Log server errors
    if (statusCode >= 500) {
      logger.error('Unhandled server error', {
        error: {
          name: error.name,
          message: error.message,
          stack: error.stack,
        },
        request: {
          method: ctx.method,
          path: ctx.path,
          query: ctx.query,
        },
      });
    } else {
      logger.warn('Request error', {
        statusCode,
        code,
        message,
        method: ctx.method,
        path: ctx.path,
      });
    }

    // Don't expose internal errors in production
    const isDev = process.env.NODE_ENV !== 'production';
    const responseBody: Record<string, unknown> = {
      error: {
        code,
        message: statusCode >= 500 && !isDev ? 'Internal server error' : message,
      },
    };

    if (error.details) {
      responseBody.error = { ...(responseBody.error as object), details: error.details };
    }

    if (isDev && statusCode >= 500 && error.stack) {
      responseBody.stack = error.stack;
    }

    ctx.status(statusCode).json(responseBody);

    // Call next to continue the middleware chain if needed
    await next();
  };
}

/**
 * Create a typed API error with the given status code and message.
 */
export function createApiError(
  message: string,
  statusCode: number,
  code?: string,
  details?: unknown,
): ApiError {
  const err = new Error(message) as ApiError;
  err.statusCode = statusCode;
  err.code = code;
  err.details = details;
  return err;
}

export function notFound(message = 'Resource not found'): ApiError {
  return createApiError(message, 404, 'NOT_FOUND');
}

export function badRequest(message: string, details?: unknown): ApiError {
  return createApiError(message, 400, 'BAD_REQUEST', details);
}

export function conflict(message: string): ApiError {
  return createApiError(message, 409, 'CONFLICT');
}
