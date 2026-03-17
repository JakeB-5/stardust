/**
 * @stardust/router - Response helper utilities
 *
 * Provides convenience functions for constructing common HTTP responses.
 * These operate on the Context object (from @stardust/http) and return
 * Response-like objects that can be used in handlers.
 */

import type { Context } from './types.js';

// ---------------------------------------------------------------------------
// Response value wrappers
// ---------------------------------------------------------------------------

/** Marker interface for response objects produced by helpers */
export interface ResponseValue {
  readonly _type: string;
  readonly status: number;
  readonly headers: Record<string, string>;
}

export interface JsonResponse extends ResponseValue {
  readonly _type: 'json';
  readonly data: unknown;
}

export interface TextResponse extends ResponseValue {
  readonly _type: 'text';
  readonly data: string;
}

export interface HtmlResponse extends ResponseValue {
  readonly _type: 'html';
  readonly data: string;
}

export interface RedirectResponse extends ResponseValue {
  readonly _type: 'redirect';
  readonly url: string;
}

export interface StreamResponse extends ResponseValue {
  readonly _type: 'stream';
  readonly readable: AsyncIterable<Uint8Array | string> | ReadableStream;
  readonly contentType: string;
}

export interface FileResponse extends ResponseValue {
  readonly _type: 'file';
  readonly filePath: string;
  readonly contentType?: string;
  readonly filename?: string;
}

export interface NoContentResponse extends ResponseValue {
  readonly _type: 'no-content';
}

export type AnyResponse =
  | JsonResponse
  | TextResponse
  | HtmlResponse
  | RedirectResponse
  | StreamResponse
  | FileResponse
  | NoContentResponse;

// ---------------------------------------------------------------------------
// Helper factories
// ---------------------------------------------------------------------------

/**
 * Create a JSON response.
 *
 * @param data - The value to serialize as JSON.
 * @param status - HTTP status code (default: 200).
 * @param headers - Additional response headers.
 */
export function json<T = unknown>(
  data: T,
  status = 200,
  headers: Record<string, string> = {},
): JsonResponse {
  return {
    _type: 'json',
    data,
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      ...headers,
    },
  };
}

/**
 * Create a plain-text response.
 *
 * @param data - The text body.
 * @param status - HTTP status code (default: 200).
 * @param headers - Additional response headers.
 */
export function text(
  data: string,
  status = 200,
  headers: Record<string, string> = {},
): TextResponse {
  return {
    _type: 'text',
    data,
    status,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      ...headers,
    },
  };
}

/**
 * Create an HTML response.
 *
 * @param data - The HTML body.
 * @param status - HTTP status code (default: 200).
 * @param headers - Additional response headers.
 */
export function html(
  data: string,
  status = 200,
  headers: Record<string, string> = {},
): HtmlResponse {
  return {
    _type: 'html',
    data,
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      ...headers,
    },
  };
}

/**
 * Create a redirect response.
 *
 * @param url - The URL to redirect to.
 * @param status - HTTP status code (default: 302).
 * @param headers - Additional response headers.
 */
export function redirect(
  url: string,
  status: 301 | 302 | 303 | 307 | 308 = 302,
  headers: Record<string, string> = {},
): RedirectResponse {
  return {
    _type: 'redirect',
    url,
    status,
    headers: {
      location: url,
      ...headers,
    },
  };
}

/**
 * Create a streaming response.
 *
 * @param readable - An async iterable or ReadableStream of chunks.
 * @param contentType - MIME type (default: application/octet-stream).
 * @param status - HTTP status code (default: 200).
 * @param headers - Additional response headers.
 */
export function stream(
  readable: AsyncIterable<Uint8Array | string> | ReadableStream,
  contentType = 'application/octet-stream',
  status = 200,
  headers: Record<string, string> = {},
): StreamResponse {
  return {
    _type: 'stream',
    readable,
    contentType,
    status,
    headers: {
      'content-type': contentType,
      'transfer-encoding': 'chunked',
      ...headers,
    },
  };
}

/**
 * Create a file-download response.
 *
 * @param filePath - Absolute or relative path to the file on disk.
 * @param options - Optional content-type override, download filename, and status.
 */
export function file(
  filePath: string,
  options: {
    contentType?: string;
    filename?: string;
    status?: number;
    headers?: Record<string, string>;
  } = {},
): FileResponse {
  const { contentType, filename, status = 200, headers = {} } = options;
  const responseHeaders: Record<string, string> = { ...headers };
  if (contentType) responseHeaders['content-type'] = contentType;
  if (filename) {
    responseHeaders['content-disposition'] = `attachment; filename="${filename}"`;
  }
  return {
    _type: 'file',
    filePath,
    contentType,
    filename,
    status,
    headers: responseHeaders,
  };
}

/**
 * Create a 204 No Content response.
 *
 * @param headers - Additional response headers.
 */
export function noContent(headers: Record<string, string> = {}): NoContentResponse {
  return {
    _type: 'no-content',
    status: 204,
    headers,
  };
}

// ---------------------------------------------------------------------------
// Context application helpers
// ---------------------------------------------------------------------------

/**
 * Apply a response value object to a Context, setting headers and sending the body.
 * This is a utility for adapters that bridge the helper objects with the Context API.
 */
export async function applyResponse(ctx: Context, response: AnyResponse): Promise<void> {
  // Set headers
  for (const [key, value] of Object.entries(response.headers)) {
    ctx.setHeader(key, value);
  }
  ctx.status = response.status;

  switch (response._type) {
    case 'json':
      await ctx.json(response.data, response.status);
      break;

    case 'text':
      await ctx.text(response.data, response.status);
      break;

    case 'html':
      await ctx.html(response.data, response.status);
      break;

    case 'redirect':
      await ctx.redirect(response.url, response.status);
      break;

    case 'stream':
      // Streaming is handled by the adapter layer; here we just signal intent
      // In a real adapter, the readable would be piped to the response stream.
      // We delegate to ctx.json with a placeholder if no stream support.
      if ('stream' in ctx && typeof (ctx as unknown as Record<string, unknown>).stream === 'function') {
        await (ctx as unknown as { stream: (r: unknown, ct: string, s: number) => Promise<void> }).stream(
          response.readable,
          response.contentType,
          response.status,
        );
      }
      break;

    case 'file':
      // File serving is adapter-specific; signal via context if available
      if ('file' in ctx && typeof (ctx as unknown as Record<string, unknown>).file === 'function') {
        await (ctx as unknown as { file: (p: string, o: unknown) => Promise<void> }).file(
          response.filePath,
          { contentType: response.contentType, filename: response.filename },
        );
      }
      break;

    case 'no-content':
      ctx.status = 204;
      // Send empty body — most adapters handle this automatically
      break;
  }
}

// ---------------------------------------------------------------------------
// Common error response factories
// ---------------------------------------------------------------------------

/**
 * Create a 400 Bad Request JSON response.
 */
export function badRequest(message = 'Bad Request', details?: unknown): JsonResponse {
  return json({ error: message, details }, 400);
}

/**
 * Create a 401 Unauthorized JSON response.
 */
export function unauthorized(message = 'Unauthorized'): JsonResponse {
  return json({ error: message }, 401);
}

/**
 * Create a 403 Forbidden JSON response.
 */
export function forbidden(message = 'Forbidden'): JsonResponse {
  return json({ error: message }, 403);
}

/**
 * Create a 404 Not Found JSON response.
 */
export function notFound(message = 'Not Found'): JsonResponse {
  return json({ error: message }, 404);
}

/**
 * Create a 409 Conflict JSON response.
 */
export function conflict(message = 'Conflict', details?: unknown): JsonResponse {
  return json({ error: message, details }, 409);
}

/**
 * Create a 422 Unprocessable Entity JSON response.
 */
export function unprocessable(message = 'Unprocessable Entity', details?: unknown): JsonResponse {
  return json({ error: message, details }, 422);
}

/**
 * Create a 429 Too Many Requests JSON response.
 */
export function tooManyRequests(message = 'Too Many Requests'): JsonResponse {
  return json({ error: message }, 429);
}

/**
 * Create a 500 Internal Server Error JSON response.
 */
export function internalError(message = 'Internal Server Error'): JsonResponse {
  return json({ error: message }, 500);
}
