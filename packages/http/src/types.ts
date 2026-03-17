/**
 * @stardust/http - Types and Interfaces
 *
 * Core type definitions for the HTTP server package.
 */

import type { IncomingMessage, ServerResponse } from 'node:http';

// ---------------------------------------------------------------------------
// Server Options
// ---------------------------------------------------------------------------

export interface HttpServerOptions {
  /** Port to listen on (default: 3000) */
  port?: number;
  /** Host to bind to (default: '0.0.0.0') */
  host?: string;
  /** TCP backlog queue size (default: 511) */
  backlog?: number;
  /** Keep-alive timeout in ms (default: 5000) */
  keepAliveTimeout?: number;
  /** Headers timeout in ms (default: 60000) */
  headersTimeout?: number;
  /** Request timeout in ms (default: 0 = disabled) */
  requestTimeout?: number;
  /** Max header size in bytes (default: 16384) */
  maxHeaderSize?: number;
}

// ---------------------------------------------------------------------------
// HTTP Methods
// ---------------------------------------------------------------------------

export type HttpMethod =
  | 'GET'
  | 'POST'
  | 'PUT'
  | 'PATCH'
  | 'DELETE'
  | 'HEAD'
  | 'OPTIONS'
  | 'TRACE'
  | 'CONNECT'
  | 'ALL';

// ---------------------------------------------------------------------------
// Route types
// ---------------------------------------------------------------------------

export interface RouteMatch {
  /** Matched route handler */
  handler: RouteHandler;
  /** Extracted path parameters */
  params: Record<string, string>;
  /** Matched route pattern */
  pattern: string;
}

export type RouteHandler = (ctx: import('./context.js').Context) => Promise<void> | void;

export interface RouteDefinition {
  method: HttpMethod;
  pattern: string;
  handler: RouteHandler;
  middleware?: import('./middleware.js').Middleware[];
}

// ---------------------------------------------------------------------------
// Body parsing
// ---------------------------------------------------------------------------

export type BodyParserType = 'json' | 'urlencoded' | 'text' | 'raw';

export interface ParsedBody {
  raw?: Buffer;
  text?: string;
  json?: unknown;
  urlencoded?: Record<string, string | string[]>;
}

// ---------------------------------------------------------------------------
// Cookie types
// ---------------------------------------------------------------------------

export interface ParsedCookie {
  [name: string]: string;
}

export interface CookieOptions {
  /** Expiry date */
  expires?: Date;
  /** Max age in seconds */
  maxAge?: number;
  /** Cookie domain */
  domain?: string;
  /** Cookie path (default: '/') */
  path?: string;
  /** Secure flag */
  secure?: boolean;
  /** HttpOnly flag */
  httpOnly?: boolean;
  /** SameSite attribute */
  sameSite?: 'Strict' | 'Lax' | 'None';
  /** Signed cookie */
  signed?: boolean;
}

// ---------------------------------------------------------------------------
// Content negotiation
// ---------------------------------------------------------------------------

export interface ContentType {
  type: string;
  subtype: string;
  suffix?: string;
  parameters: Record<string, string>;
  quality: number;
}

// ---------------------------------------------------------------------------
// Range request
// ---------------------------------------------------------------------------

export interface Range {
  start: number;
  end: number;
}

export interface RangeParseResult {
  type: string;
  ranges: Range[];
}

// ---------------------------------------------------------------------------
// Static file serving
// ---------------------------------------------------------------------------

export interface StaticOptions {
  /** Root directory for static files */
  root?: string;
  /** Index file names */
  index?: string | string[];
  /** Enable directory listing */
  directoryListing?: boolean;
  /** Cache-Control max-age in seconds */
  maxAge?: number;
  /** Dotfiles handling: 'allow' | 'deny' | 'ignore' */
  dotfiles?: 'allow' | 'deny' | 'ignore';
  /** ETag generation */
  etag?: boolean;
  /** Last-Modified header */
  lastModified?: boolean;
  /** Custom headers function */
  setHeaders?: (res: ServerResponse, path: string, stat: import('node:fs').Stats) => void;
  /** Extensions to try */
  extensions?: string[];
  /** Redirect to trailing slash */
  redirect?: boolean;
}

// ---------------------------------------------------------------------------
// CORS options
// ---------------------------------------------------------------------------

export interface CorsOptions {
  /** Allowed origins. String, regex, array, or function */
  origin?: string | RegExp | string[] | ((origin: string) => boolean | string) | boolean;
  /** Allowed HTTP methods */
  methods?: string | string[];
  /** Allowed headers */
  allowedHeaders?: string | string[];
  /** Exposed headers */
  exposedHeaders?: string | string[];
  /** Allow credentials */
  credentials?: boolean;
  /** Preflight max age in seconds */
  maxAge?: number;
  /** Pass preflight to next handler */
  preflightContinue?: boolean;
  /** Status code for successful OPTIONS */
  optionsSuccessStatus?: number;
}

// ---------------------------------------------------------------------------
// Body parser options
// ---------------------------------------------------------------------------

export interface BodyParserOptions {
  /** Max request body size (default: '1mb') */
  limit?: number | string;
  /** Content-type to parse (default: detected) */
  type?: string | string[];
  /** Whether to inflate compressed bodies */
  inflate?: boolean;
  /** Strict mode for JSON (only objects/arrays) */
  strict?: boolean;
  /** Encoding for text parsing (default: 'utf-8') */
  encoding?: BufferEncoding;
}

// ---------------------------------------------------------------------------
// Compression options
// ---------------------------------------------------------------------------

export interface CompressionOptions {
  /** Minimum response size to compress (default: 1024) */
  threshold?: number;
  /** Content types to compress */
  filter?: (contentType: string) => boolean;
  /** Compression level (0-9) */
  level?: number;
  /** zlib memory level (1-9) */
  memLevel?: number;
  /** zlib strategy */
  strategy?: number;
}

// ---------------------------------------------------------------------------
// Error handler options
// ---------------------------------------------------------------------------

export interface ErrorHandlerOptions {
  /** Include stack traces in responses */
  includeStack?: boolean;
  /** Environment: 'development' | 'production' */
  env?: 'development' | 'production' | 'test';
  /** Custom error formatter */
  formatter?: (err: Error, isDev: boolean) => Record<string, unknown>;
  /** Logger instance */
  logger?: {
    error(message: string, data?: Record<string, unknown>): void;
  };
}

// ---------------------------------------------------------------------------
// Middleware types
// ---------------------------------------------------------------------------

export type NextFunction = () => Promise<void>;

// ---------------------------------------------------------------------------
// Request/Response raw types
// ---------------------------------------------------------------------------

export type RawRequest = IncomingMessage;
export type RawResponse = ServerResponse;
