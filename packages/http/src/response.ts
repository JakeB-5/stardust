/**
 * @stardust/http - StardustResponse
 *
 * Wraps Node.js ServerResponse with a rich chainable API for building
 * HTTP responses: JSON, HTML, text, redirects, streaming, and cookies.
 */

import type { ServerResponse, OutgoingHttpHeaders } from 'node:http';
import { Stream } from 'node:stream';
import type { CookieOptions } from './types.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function serializeCookieValue(name: string, value: string, options: CookieOptions): string {
  let str = `${encodeURIComponent(name)}=${encodeURIComponent(value)}`;

  if (options.maxAge !== undefined) {
    str += `; Max-Age=${Math.floor(options.maxAge)}`;
  }
  if (options.domain) {
    str += `; Domain=${options.domain}`;
  }
  const path = options.path ?? '/';
  str += `; Path=${path}`;

  if (options.expires) {
    str += `; Expires=${options.expires.toUTCString()}`;
  }
  if (options.httpOnly) {
    str += '; HttpOnly';
  }
  if (options.secure) {
    str += '; Secure';
  }
  if (options.sameSite) {
    str += `; SameSite=${options.sameSite}`;
  }
  return str;
}

const STATUS_MESSAGES: Record<number, string> = {
  100: 'Continue',
  101: 'Switching Protocols',
  102: 'Processing',
  200: 'OK',
  201: 'Created',
  202: 'Accepted',
  203: 'Non-Authoritative Information',
  204: 'No Content',
  205: 'Reset Content',
  206: 'Partial Content',
  207: 'Multi-Status',
  301: 'Moved Permanently',
  302: 'Found',
  303: 'See Other',
  304: 'Not Modified',
  307: 'Temporary Redirect',
  308: 'Permanent Redirect',
  400: 'Bad Request',
  401: 'Unauthorized',
  402: 'Payment Required',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
  406: 'Not Acceptable',
  407: 'Proxy Authentication Required',
  408: 'Request Timeout',
  409: 'Conflict',
  410: 'Gone',
  411: 'Length Required',
  412: 'Precondition Failed',
  413: 'Payload Too Large',
  414: 'URI Too Long',
  415: 'Unsupported Media Type',
  416: 'Range Not Satisfiable',
  417: 'Expectation Failed',
  418: "I'm a Teapot",
  422: 'Unprocessable Entity',
  423: 'Locked',
  424: 'Failed Dependency',
  425: 'Too Early',
  426: 'Upgrade Required',
  428: 'Precondition Required',
  429: 'Too Many Requests',
  431: 'Request Header Fields Too Large',
  451: 'Unavailable For Legal Reasons',
  500: 'Internal Server Error',
  501: 'Not Implemented',
  502: 'Bad Gateway',
  503: 'Service Unavailable',
  504: 'Gateway Timeout',
  505: 'HTTP Version Not Supported',
  507: 'Insufficient Storage',
  508: 'Loop Detected',
  510: 'Not Extended',
  511: 'Network Authentication Required',
};

// ---------------------------------------------------------------------------
// StardustResponse
// ---------------------------------------------------------------------------

export class StardustResponse {
  private readonly _raw: ServerResponse;
  private _statusCode = 200;
  private _headersSent = false;

  constructor(raw: ServerResponse) {
    this._raw = raw;
  }

  // -------------------------------------------------------------------------
  // Raw access
  // -------------------------------------------------------------------------

  /** The underlying Node.js ServerResponse */
  get raw(): ServerResponse {
    return this._raw;
  }

  // -------------------------------------------------------------------------
  // Status code
  // -------------------------------------------------------------------------

  /**
   * Set the HTTP status code. Returns `this` for chaining.
   */
  status(code: number): this {
    this._statusCode = code;
    this._raw.statusCode = code;
    return this;
  }

  /** Current status code */
  get statusCode(): number {
    return this._statusCode;
  }

  /** Whether headers have been sent */
  get headersSent(): boolean {
    return this._raw.headersSent;
  }

  /** Whether the response is finished */
  get finished(): boolean {
    return this._raw.writableEnded || this._raw.finished;
  }

  // -------------------------------------------------------------------------
  // Headers
  // -------------------------------------------------------------------------

  /**
   * Set a response header. Returns `this` for chaining.
   */
  setHeader(name: string, value: string | string[] | number): this {
    this._raw.setHeader(name, value);
    return this;
  }

  /**
   * Get a previously set response header.
   */
  getHeader(name: string): string | string[] | number | undefined {
    return this._raw.getHeader(name) as string | string[] | number | undefined;
  }

  /**
   * Remove a response header. Returns `this` for chaining.
   */
  removeHeader(name: string): this {
    this._raw.removeHeader(name);
    return this;
  }

  /**
   * Set multiple headers at once. Returns `this` for chaining.
   */
  headers(headers: OutgoingHttpHeaders): this {
    for (const [key, value] of Object.entries(headers)) {
      if (value !== undefined) {
        this._raw.setHeader(key, value as string | string[] | number);
      }
    }
    return this;
  }

  /**
   * Set Content-Type header. Returns `this` for chaining.
   */
  type(contentType: string): this {
    const normalized = this._normalizeContentType(contentType);
    this._raw.setHeader('Content-Type', normalized);
    return this;
  }

  private _normalizeContentType(type: string): string {
    if (type.includes('/')) return type;
    const types: Record<string, string> = {
      json: 'application/json; charset=utf-8',
      html: 'text/html; charset=utf-8',
      text: 'text/plain; charset=utf-8',
      xml: 'application/xml; charset=utf-8',
      form: 'application/x-www-form-urlencoded',
      bin: 'application/octet-stream',
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      gif: 'image/gif',
      svg: 'image/svg+xml',
      ico: 'image/x-icon',
      pdf: 'application/pdf',
      css: 'text/css; charset=utf-8',
      js: 'application/javascript; charset=utf-8',
    };
    return types[type.toLowerCase()] ?? `application/${type}`;
  }

  // -------------------------------------------------------------------------
  // Cookies
  // -------------------------------------------------------------------------

  /**
   * Set a cookie. Returns `this` for chaining.
   */
  cookie(name: string, value: string, options: CookieOptions = {}): this {
    const serialized = serializeCookieValue(name, value, options);
    const existing = this._raw.getHeader('Set-Cookie');
    if (Array.isArray(existing)) {
      this._raw.setHeader('Set-Cookie', [...existing, serialized]);
    } else if (existing) {
      this._raw.setHeader('Set-Cookie', [existing as string, serialized]);
    } else {
      this._raw.setHeader('Set-Cookie', serialized);
    }
    return this;
  }

  /**
   * Clear a cookie by setting its expires to the past. Returns `this` for chaining.
   */
  clearCookie(name: string, options: Omit<CookieOptions, 'maxAge' | 'expires'> = {}): this {
    return this.cookie(name, '', {
      ...options,
      expires: new Date(0),
      maxAge: undefined,
    });
  }

  // -------------------------------------------------------------------------
  // Body writers
  // -------------------------------------------------------------------------

  /**
   * Send a JSON response. Sets Content-Type to application/json.
   */
  json(data: unknown, replacer?: Parameters<typeof JSON.stringify>[1], space?: number): void {
    const body = JSON.stringify(data, replacer, space);
    this._raw.setHeader('Content-Type', 'application/json; charset=utf-8');
    this._raw.setHeader('Content-Length', Buffer.byteLength(body, 'utf-8'));
    this._raw.statusCode = this._statusCode;
    this._raw.end(body, 'utf-8');
  }

  /**
   * Send a plain text response.
   */
  text(data: string, encoding: BufferEncoding = 'utf-8'): void {
    const body = Buffer.from(data, encoding);
    this._raw.setHeader('Content-Type', 'text/plain; charset=utf-8');
    this._raw.setHeader('Content-Length', body.length);
    this._raw.statusCode = this._statusCode;
    this._raw.end(body);
  }

  /**
   * Send an HTML response.
   */
  html(data: string, encoding: BufferEncoding = 'utf-8'): void {
    const body = Buffer.from(data, encoding);
    this._raw.setHeader('Content-Type', 'text/html; charset=utf-8');
    this._raw.setHeader('Content-Length', body.length);
    this._raw.statusCode = this._statusCode;
    this._raw.end(body);
  }

  /**
   * Send a response body. Detects type from content.
   * - Buffer → application/octet-stream
   * - string → text/plain or text/html
   * - object → application/json
   */
  send(data: unknown): void {
    if (data === null || data === undefined) {
      this._raw.statusCode = this._statusCode;
      this._raw.end();
      return;
    }

    if (Buffer.isBuffer(data)) {
      if (!this._raw.getHeader('Content-Type')) {
        this._raw.setHeader('Content-Type', 'application/octet-stream');
      }
      this._raw.setHeader('Content-Length', data.length);
      this._raw.statusCode = this._statusCode;
      this._raw.end(data);
      return;
    }

    if (typeof data === 'string') {
      const contentType = this._raw.getHeader('Content-Type');
      if (!contentType) {
        // Detect HTML
        if (data.trimStart().startsWith('<')) {
          this._raw.setHeader('Content-Type', 'text/html; charset=utf-8');
        } else {
          this._raw.setHeader('Content-Type', 'text/plain; charset=utf-8');
        }
      }
      const body = Buffer.from(data, 'utf-8');
      this._raw.setHeader('Content-Length', body.length);
      this._raw.statusCode = this._statusCode;
      this._raw.end(body);
      return;
    }

    if (typeof data === 'object') {
      this.json(data);
      return;
    }

    // Fallback: convert to string
    this.text(String(data));
  }

  /**
   * Send an empty response (no body).
   */
  end(): void {
    this._raw.statusCode = this._statusCode;
    this._raw.end();
  }

  /**
   * Send a redirect response.
   */
  redirect(url: string, statusCode = 302): void {
    this._raw.setHeader('Location', url);
    this._raw.statusCode = statusCode;
    const body = `<p>Redirecting to <a href="${url}">${url}</a></p>`;
    this._raw.setHeader('Content-Type', 'text/html; charset=utf-8');
    this._raw.setHeader('Content-Length', Buffer.byteLength(body, 'utf-8'));
    this._raw.end(body);
  }

  /**
   * Trigger a file download by setting Content-Disposition header.
   */
  download(filename: string): this {
    this._raw.setHeader(
      'Content-Disposition',
      `attachment; filename="${encodeURIComponent(filename)}"`,
    );
    return this;
  }

  /**
   * Pipe a readable stream as the response body.
   */
  stream(readable: NodeJS.ReadableStream, contentType?: string): void {
    if (contentType) {
      this._raw.setHeader('Content-Type', contentType);
    } else if (!this._raw.getHeader('Content-Type')) {
      this._raw.setHeader('Content-Type', 'application/octet-stream');
    }
    this._raw.statusCode = this._statusCode;

    (readable as Stream).pipe(this._raw);
  }

  /**
   * Write a chunk of data without ending the response.
   */
  write(chunk: string | Buffer, encoding?: BufferEncoding): boolean {
    if (!this._raw.headersSent) {
      this._raw.statusCode = this._statusCode;
    }
    if (encoding) {
      return this._raw.write(chunk, encoding);
    }
    return this._raw.write(chunk);
  }

  /**
   * Flush any buffered response data.
   */
  flush(): void {
    if (typeof (this._raw as unknown as { flush?: () => void }).flush === 'function') {
      (this._raw as unknown as { flush: () => void }).flush();
    }
  }

  // -------------------------------------------------------------------------
  // Status helpers
  // -------------------------------------------------------------------------

  /** Respond with 200 OK */
  ok(data?: unknown): void {
    this.status(200).send(data);
  }

  /** Respond with 201 Created */
  created(data?: unknown, location?: string): void {
    if (location) this._raw.setHeader('Location', location);
    this.status(201).send(data);
  }

  /** Respond with 204 No Content */
  noContent(): void {
    this.status(204).end();
  }

  /** Respond with 400 Bad Request */
  badRequest(message?: string): void {
    this.status(400).json({
      error: { code: 'BAD_REQUEST', message: message ?? STATUS_MESSAGES[400] },
    });
  }

  /** Respond with 401 Unauthorized */
  unauthorized(message?: string): void {
    this.status(401).json({
      error: { code: 'UNAUTHORIZED', message: message ?? STATUS_MESSAGES[401] },
    });
  }

  /** Respond with 403 Forbidden */
  forbidden(message?: string): void {
    this.status(403).json({
      error: { code: 'FORBIDDEN', message: message ?? STATUS_MESSAGES[403] },
    });
  }

  /** Respond with 404 Not Found */
  notFound(message?: string): void {
    this.status(404).json({
      error: { code: 'NOT_FOUND', message: message ?? STATUS_MESSAGES[404] },
    });
  }

  /** Respond with 409 Conflict */
  conflict(message?: string): void {
    this.status(409).json({
      error: { code: 'CONFLICT', message: message ?? STATUS_MESSAGES[409] },
    });
  }

  /** Respond with 422 Unprocessable Entity */
  unprocessable(message?: string): void {
    this.status(422).json({
      error: { code: 'UNPROCESSABLE_ENTITY', message: message ?? STATUS_MESSAGES[422] },
    });
  }

  /** Respond with 429 Too Many Requests */
  tooManyRequests(message?: string): void {
    this.status(429).json({
      error: { code: 'TOO_MANY_REQUESTS', message: message ?? STATUS_MESSAGES[429] },
    });
  }

  /** Respond with 500 Internal Server Error */
  internalError(message?: string): void {
    this.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: message ?? STATUS_MESSAGES[500] },
    });
  }

  /** Respond with 503 Service Unavailable */
  serviceUnavailable(message?: string): void {
    this.status(503).json({
      error: { code: 'SERVICE_UNAVAILABLE', message: message ?? STATUS_MESSAGES[503] },
    });
  }

  // -------------------------------------------------------------------------
  // Caching helpers
  // -------------------------------------------------------------------------

  /**
   * Set ETag header. Returns `this` for chaining.
   */
  etag(value: string, weak = false): this {
    const tag = weak ? `W/"${value}"` : `"${value}"`;
    this._raw.setHeader('ETag', tag);
    return this;
  }

  /**
   * Set Last-Modified header. Returns `this` for chaining.
   */
  lastModified(date: Date): this {
    this._raw.setHeader('Last-Modified', date.toUTCString());
    return this;
  }

  /**
   * Set Cache-Control header. Returns `this` for chaining.
   */
  cacheControl(directive: string): this {
    this._raw.setHeader('Cache-Control', directive);
    return this;
  }

  /**
   * Set no-cache headers. Returns `this` for chaining.
   */
  noCache(): this {
    this._raw.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    this._raw.setHeader('Pragma', 'no-cache');
    this._raw.setHeader('Expires', '0');
    return this;
  }

  // -------------------------------------------------------------------------
  // Vary
  // -------------------------------------------------------------------------

  /**
   * Add a field to the Vary header. Returns `this` for chaining.
   */
  vary(field: string): this {
    const existing = this._raw.getHeader('Vary');
    if (!existing) {
      this._raw.setHeader('Vary', field);
    } else if (typeof existing === 'string') {
      if (!existing.toLowerCase().includes(field.toLowerCase())) {
        this._raw.setHeader('Vary', `${existing}, ${field}`);
      }
    } else if (Array.isArray(existing)) {
      if (!existing.some((v) => (v as string).toLowerCase().includes(field.toLowerCase()))) {
        this._raw.setHeader('Vary', [...existing, field]);
      }
    }
    return this;
  }
}
