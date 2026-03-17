/**
 * @stardust/http - Context
 *
 * Combines StardustRequest and StardustResponse into a single context object
 * that is passed through the middleware pipeline.
 */

import { StardustRequest } from './request.js';
import { StardustResponse } from './response.js';
import { StardustError } from '@stardust/core';

// ---------------------------------------------------------------------------
// HttpError
// ---------------------------------------------------------------------------

/**
 * An HTTP error with a status code and optional message.
 * Used by `ctx.throw()` to abort request processing.
 */
export class HttpError extends Error {
  readonly statusCode: number;
  readonly expose: boolean;
  readonly details?: unknown;

  constructor(statusCode: number, message?: string, details?: unknown, expose?: boolean) {
    super(message ?? httpStatusMessage(statusCode));
    this.name = 'HttpError';
    this.statusCode = statusCode;
    this.expose = expose ?? statusCode < 500;
    this.details = details;
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }
}

function httpStatusMessage(code: number): string {
  const messages: Record<number, string> = {
    400: 'Bad Request',
    401: 'Unauthorized',
    403: 'Forbidden',
    404: 'Not Found',
    405: 'Method Not Allowed',
    408: 'Request Timeout',
    409: 'Conflict',
    410: 'Gone',
    413: 'Payload Too Large',
    415: 'Unsupported Media Type',
    422: 'Unprocessable Entity',
    429: 'Too Many Requests',
    500: 'Internal Server Error',
    501: 'Not Implemented',
    502: 'Bad Gateway',
    503: 'Service Unavailable',
    504: 'Gateway Timeout',
  };
  return messages[code] ?? `HTTP Error ${code}`;
}

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

/**
 * Request context passed through the middleware pipeline.
 * Combines request, response, and mutable state.
 */
export class Context {
  /** The parsed request wrapper */
  readonly request: StardustRequest;

  /** The response wrapper */
  readonly response: StardustResponse;

  /** Mutable state bag for passing data between middlewares */
  readonly state: Record<string, unknown> = {};

  /** Path parameters extracted by the router */
  private _params: Record<string, string> = {};

  constructor(request: StardustRequest, response: StardustResponse) {
    this.request = request;
    this.response = response;
  }

  // -------------------------------------------------------------------------
  // Shorthand aliases
  // -------------------------------------------------------------------------

  /** Alias for `this.request` */
  get req(): StardustRequest {
    return this.request;
  }

  /** Alias for `this.response` */
  get res(): StardustResponse {
    return this.response;
  }

  // -------------------------------------------------------------------------
  // Request shorthand
  // -------------------------------------------------------------------------

  /** Path parameters */
  get params(): Record<string, string> {
    return this.request.params;
  }

  /** Query parameters */
  get query(): Record<string, string | string[]> {
    return this.request.query;
  }

  /** Parsed request body */
  get body(): unknown {
    return this.request.body;
  }

  /** HTTP method */
  get method(): string {
    return this.request.method;
  }

  /** Request path */
  get path(): string {
    return this.request.path;
  }

  /** Client IP address */
  get ip(): string {
    return this.request.ip;
  }

  // -------------------------------------------------------------------------
  // Response shorthand
  // -------------------------------------------------------------------------

  /**
   * Send a JSON response. Shorthand for `ctx.response.json(data)`.
   */
  json(data: unknown): void {
    this.response.json(data);
  }

  /**
   * Send a plain text response. Shorthand for `ctx.response.text(data)`.
   */
  text(data: string): void {
    this.response.text(data);
  }

  /**
   * Send an HTML response. Shorthand for `ctx.response.html(data)`.
   */
  html(data: string): void {
    this.response.html(data);
  }

  /**
   * Send a redirect response. Shorthand for `ctx.response.redirect(url, code)`.
   */
  redirect(url: string, statusCode?: number): void {
    this.response.redirect(url, statusCode);
  }

  /**
   * Send a generic response. Shorthand for `ctx.response.send(data)`.
   */
  send(data: unknown): void {
    this.response.send(data);
  }

  /**
   * Set the response status code. Returns the context for chaining.
   */
  status(code: number): this {
    this.response.status(code);
    return this;
  }

  // -------------------------------------------------------------------------
  // Error helpers
  // -------------------------------------------------------------------------

  /**
   * Throw an HTTP error, aborting the current middleware chain.
   * The error will be caught by the error handler middleware.
   *
   * @param statusCode - HTTP status code
   * @param message    - Optional error message
   * @param details    - Optional structured detail payload
   *
   * @example
   * ctx.throw(404, 'User not found');
   * ctx.throw(400, 'Invalid input', { field: 'email' });
   */
  throw(statusCode: number, message?: string, details?: unknown): never {
    throw new HttpError(statusCode, message, details);
  }

  /**
   * Assert a condition. Throws an HttpError if the condition is falsy.
   *
   * @example
   * ctx.assert(user !== null, 404, 'User not found');
   * ctx.assert(req.body !== undefined, 400, 'Body required');
   */
  assert(condition: unknown, statusCode: number, message?: string, details?: unknown): asserts condition {
    if (!condition) {
      this.throw(statusCode, message, details);
    }
  }

  // -------------------------------------------------------------------------
  // State helpers
  // -------------------------------------------------------------------------

  /**
   * Get a value from the context state.
   */
  get<T>(key: string): T | undefined {
    return this.state[key] as T | undefined;
  }

  /**
   * Set a value in the context state.
   */
  set(key: string, value: unknown): this {
    this.state[key] = value;
    return this;
  }

  /**
   * Check if a key exists in the context state.
   */
  has(key: string): boolean {
    return key in this.state;
  }

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  /**
   * Whether the response has been sent.
   */
  get responded(): boolean {
    return this.response.finished || this.response.headersSent;
  }

  /**
   * Convert a StardustError into an HttpError for use in throw().
   */
  static fromStardustError(err: StardustError): HttpError {
    return new HttpError(err.statusCode, err.message, err.details, err.statusCode < 500);
  }
}
