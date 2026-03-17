/**
 * @stardust/http - StardustRequest
 *
 * Wraps Node.js IncomingMessage with a rich API for parsing headers,
 * body, cookies, query parameters, and content negotiation.
 */

import type { IncomingMessage } from 'node:http';
import { URL } from 'node:url';
import type { ParsedCookie, ContentType, RangeParseResult, Range } from './types.js';

// ---------------------------------------------------------------------------
// Cookie parser
// ---------------------------------------------------------------------------

function parseCookies(cookieHeader: string | undefined): ParsedCookie {
  const cookies: ParsedCookie = {};
  if (!cookieHeader) return cookies;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx < 0) continue;
    const key = pair.slice(0, idx).trim();
    let val = pair.slice(idx + 1).trim();
    if (val.startsWith('"')) val = val.slice(1, -1);
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  }
  return cookies;
}

// ---------------------------------------------------------------------------
// Content-type parser
// ---------------------------------------------------------------------------

function parseContentType(header: string): ContentType | null {
  if (!header) return null;
  const parts = header.split(';').map((s) => s.trim());
  const mediaType = parts[0]!;
  const slashIdx = mediaType.indexOf('/');
  if (slashIdx < 0) return null;

  const type = mediaType.slice(0, slashIdx).toLowerCase();
  const rest = mediaType.slice(slashIdx + 1);
  const plusIdx = rest.indexOf('+');
  let subtype: string;
  let suffix: string | undefined;
  if (plusIdx >= 0) {
    subtype = rest.slice(0, plusIdx).toLowerCase();
    suffix = rest.slice(plusIdx + 1).toLowerCase();
  } else {
    subtype = rest.toLowerCase();
  }

  const parameters: Record<string, string> = {};
  for (let i = 1; i < parts.length; i++) {
    const eq = parts[i]!.indexOf('=');
    if (eq < 0) continue;
    const paramKey = parts[i]!.slice(0, eq).trim().toLowerCase();
    let paramVal = parts[i]!.slice(eq + 1).trim();
    if (paramVal.startsWith('"') && paramVal.endsWith('"')) {
      paramVal = paramVal.slice(1, -1);
    }
    parameters[paramKey] = paramVal;
  }

  return { type, subtype, suffix, parameters, quality: 1 };
}

// ---------------------------------------------------------------------------
// Accept header parser
// ---------------------------------------------------------------------------

function parseAccept(header: string | undefined): ContentType[] {
  if (!header) return [];
  return header
    .split(',')
    .map((part) => {
      const trimmed = part.trim();
      const parsed = parseContentType(trimmed);
      if (!parsed) return null;
      const q = parsed.parameters['q'];
      if (q !== undefined) {
        parsed.quality = parseFloat(q) || 0;
        delete parsed.parameters['q'];
      }
      return parsed;
    })
    .filter((ct): ct is ContentType => ct !== null)
    .sort((a, b) => b.quality - a.quality);
}

// ---------------------------------------------------------------------------
// Range header parser
// ---------------------------------------------------------------------------

function parseRange(header: string, size: number): RangeParseResult | null {
  const idx = header.indexOf('=');
  if (idx < 0) return null;
  const rangeType = header.slice(0, idx).trim();
  const rangeStr = header.slice(idx + 1);
  const ranges: Range[] = [];

  for (const range of rangeStr.split(',')) {
    const trimmed = range.trim();
    const dashIdx = trimmed.indexOf('-');
    if (dashIdx < 0) return null;
    const startStr = trimmed.slice(0, dashIdx).trim();
    const endStr = trimmed.slice(dashIdx + 1).trim();

    let start: number;
    let end: number;

    if (startStr === '') {
      // Suffix range: -N means last N bytes
      end = size - 1;
      start = size - parseInt(endStr, 10);
      if (start < 0) start = 0;
    } else {
      start = parseInt(startStr, 10);
      end = endStr === '' ? size - 1 : parseInt(endStr, 10);
    }

    if (isNaN(start) || isNaN(end) || start > end || end >= size) {
      continue;
    }
    ranges.push({ start, end });
  }

  if (ranges.length === 0) return null;
  return { type: rangeType, ranges };
}

// ---------------------------------------------------------------------------
// IP extraction
// ---------------------------------------------------------------------------

function extractIp(
  req: IncomingMessage,
  trustProxy: boolean | number | string[],
): string {
  const socket = req.socket;
  const remoteAddr = socket?.remoteAddress ?? '127.0.0.1';

  if (!trustProxy) return remoteAddr;

  const xForwardedFor = req.headers['x-forwarded-for'];
  if (!xForwardedFor) return remoteAddr;

  const ips = (typeof xForwardedFor === 'string' ? xForwardedFor : xForwardedFor[0]!)
    .split(',')
    .map((s) => s.trim());

  if (trustProxy === true) {
    return ips[0] ?? remoteAddr;
  }

  if (typeof trustProxy === 'number') {
    return ips[ips.length - 1 - trustProxy] ?? remoteAddr;
  }

  if (Array.isArray(trustProxy)) {
    // Find the first IP not in the trusted proxy list
    for (let i = ips.length - 1; i >= 0; i--) {
      if (!trustProxy.includes(ips[i]!)) {
        return ips[i]!;
      }
    }
  }

  return remoteAddr;
}

// ---------------------------------------------------------------------------
// StardustRequest
// ---------------------------------------------------------------------------

export interface StardustRequestOptions {
  /** Whether to trust proxy headers for IP extraction */
  trustProxy?: boolean | number | string[];
  /** Pre-set path parameters from router */
  params?: Record<string, string>;
  /** Base URL for parsing */
  baseUrl?: string;
}

export class StardustRequest {
  private readonly _raw: IncomingMessage;
  private readonly _trustProxy: boolean | number | string[];
  private _parsedUrl: URL | null = null;
  private _cookies: ParsedCookie | null = null;
  private _body: unknown = undefined;
  private _bodyParsed = false;
  private _params: Record<string, string>;

  constructor(raw: IncomingMessage, options: StardustRequestOptions = {}) {
    this._raw = raw;
    this._trustProxy = options.trustProxy ?? false;
    this._params = options.params ?? {};
  }

  // -------------------------------------------------------------------------
  // Raw access
  // -------------------------------------------------------------------------

  /** The underlying Node.js IncomingMessage */
  get raw(): IncomingMessage {
    return this._raw;
  }

  // -------------------------------------------------------------------------
  // URL / Path / Query
  // -------------------------------------------------------------------------

  private _getUrl(): URL {
    if (!this._parsedUrl) {
      const base = `http://${this._raw.headers.host ?? 'localhost'}`;
      this._parsedUrl = new URL(this._raw.url ?? '/', base);
    }
    return this._parsedUrl;
  }

  /** Full request URL string */
  get url(): string {
    return this._raw.url ?? '/';
  }

  /** Parsed URL object */
  get parsedUrl(): URL {
    return this._getUrl();
  }

  /** Request pathname (without query string) */
  get path(): string {
    return this._getUrl().pathname;
  }

  /** Query string (without leading '?') */
  get queryString(): string {
    return this._getUrl().search.slice(1);
  }

  /** Parsed query parameters */
  get query(): Record<string, string | string[]> {
    const result: Record<string, string | string[]> = {};
    this._getUrl().searchParams.forEach((value, key) => {
      const existing = result[key];
      if (existing === undefined) {
        result[key] = value;
      } else if (Array.isArray(existing)) {
        existing.push(value);
      } else {
        result[key] = [existing, value];
      }
    });
    return result;
  }

  /** Get a single query parameter value */
  getQuery(key: string): string | undefined {
    return this._getUrl().searchParams.get(key) ?? undefined;
  }

  /** Get all values for a query parameter */
  getQueryAll(key: string): string[] {
    return this._getUrl().searchParams.getAll(key);
  }

  // -------------------------------------------------------------------------
  // Method
  // -------------------------------------------------------------------------

  /** HTTP method (uppercase) */
  get method(): string {
    return (this._raw.method ?? 'GET').toUpperCase();
  }

  // -------------------------------------------------------------------------
  // Path parameters
  // -------------------------------------------------------------------------

  /** Path parameters extracted by the router */
  get params(): Record<string, string> {
    return this._params;
  }

  /** Set path parameters (called by router) */
  setParams(params: Record<string, string>): void {
    this._params = params;
  }

  /** Get a single path parameter */
  getParam(key: string): string | undefined {
    return this._params[key];
  }

  // -------------------------------------------------------------------------
  // Headers
  // -------------------------------------------------------------------------

  /** All request headers */
  get headers(): Record<string, string | string[] | undefined> {
    return this._raw.headers as Record<string, string | string[] | undefined>;
  }

  /** Get a header value (case-insensitive) */
  getHeader(name: string): string | string[] | undefined {
    return this._raw.headers[name.toLowerCase()];
  }

  /** Get a header value as a string */
  getHeaderString(name: string): string | undefined {
    const val = this._raw.headers[name.toLowerCase()];
    if (Array.isArray(val)) return val.join(', ');
    return val;
  }

  /** Whether the request has a specific header */
  hasHeader(name: string): boolean {
    return name.toLowerCase() in this._raw.headers;
  }

  /** Content-Type header */
  get contentType(): string | undefined {
    return this.getHeaderString('content-type');
  }

  /** Content-Length header value */
  get contentLength(): number | undefined {
    const val = this.getHeaderString('content-length');
    if (val === undefined) return undefined;
    const n = parseInt(val, 10);
    return isNaN(n) ? undefined : n;
  }

  /** Authorization header */
  get authorization(): string | undefined {
    return this.getHeaderString('authorization');
  }

  /** Host header */
  get host(): string {
    return this.getHeaderString('host') ?? 'localhost';
  }

  /** Origin header */
  get origin(): string | undefined {
    return this.getHeaderString('origin');
  }

  /** Referer header */
  get referer(): string | undefined {
    return this.getHeaderString('referer');
  }

  /** User-Agent header */
  get userAgent(): string | undefined {
    return this.getHeaderString('user-agent');
  }

  /** Accept header */
  get accept(): string | undefined {
    return this.getHeaderString('accept');
  }

  /** Accept-Encoding header */
  get acceptEncoding(): string | undefined {
    return this.getHeaderString('accept-encoding');
  }

  /** Accept-Language header */
  get acceptLanguage(): string | undefined {
    return this.getHeaderString('accept-language');
  }

  // -------------------------------------------------------------------------
  // Cookies
  // -------------------------------------------------------------------------

  /** All cookies parsed from Cookie header */
  get cookies(): ParsedCookie {
    if (!this._cookies) {
      this._cookies = parseCookies(this.getHeaderString('cookie'));
    }
    return this._cookies;
  }

  /** Get a single cookie by name */
  getCookie(name: string): string | undefined {
    return this.cookies[name];
  }

  // -------------------------------------------------------------------------
  // Body
  // -------------------------------------------------------------------------

  /** Parsed request body (set by body parser middleware) */
  get body(): unknown {
    return this._body;
  }

  /** Set the parsed body (called by body parser middleware) */
  setBody(body: unknown): void {
    this._body = body;
    this._bodyParsed = true;
  }

  /** Whether the body has been parsed */
  get bodyParsed(): boolean {
    return this._bodyParsed;
  }

  /**
   * Read and parse the request body as JSON.
   * Returns the parsed object or throws on error.
   */
  async json<T = unknown>(): Promise<T> {
    const text = await this.text();
    return JSON.parse(text) as T;
  }

  /**
   * Read the request body as text.
   */
  async text(encoding: BufferEncoding = 'utf-8'): Promise<string> {
    const buf = await this.buffer();
    return buf.toString(encoding);
  }

  /**
   * Read the request body as a raw Buffer.
   */
  async buffer(): Promise<Buffer> {
    return new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = [];
      this._raw.on('data', (chunk: Buffer) => chunks.push(chunk));
      this._raw.on('end', () => resolve(Buffer.concat(chunks)));
      this._raw.on('error', reject);
    });
  }

  /**
   * Read and parse as URL-encoded form data.
   */
  async formData(): Promise<Record<string, string | string[]>> {
    const text = await this.text();
    const params = new URLSearchParams(text);
    const result: Record<string, string | string[]> = {};
    params.forEach((value, key) => {
      const existing = result[key];
      if (existing === undefined) {
        result[key] = value;
      } else if (Array.isArray(existing)) {
        existing.push(value);
      } else {
        result[key] = [existing, value];
      }
    });
    return result;
  }

  // -------------------------------------------------------------------------
  // Content-type checking
  // -------------------------------------------------------------------------

  /**
   * Check if the request content-type matches the given types.
   * Returns the matched type or false.
   *
   * @example
   * req.is('application/json') // 'application/json' | false
   * req.is('json') // shorthand for 'application/json'
   */
  is(...types: string[]): string | false {
    const contentType = this.contentType;
    if (!contentType) return false;

    const parsed = parseContentType(contentType);
    if (!parsed) return false;

    const fullType = `${parsed.type}/${parsed.subtype}`;

    for (const type of types) {
      const normalized = this._normalizeType(type);
      if (normalized === '*/*') return fullType;
      if (normalized === `${parsed.type}/*`) return fullType;
      if (normalized === fullType) return fullType;
      // Handle suffix matching like 'json' -> 'application/json'
      if (parsed.suffix && normalized === `${parsed.type}/${parsed.suffix}`) return fullType;
    }
    return false;
  }

  private _normalizeType(type: string): string {
    if (type.includes('/')) return type.toLowerCase();
    // Shorthand types
    const shorthands: Record<string, string> = {
      json: 'application/json',
      html: 'text/html',
      text: 'text/plain',
      form: 'application/x-www-form-urlencoded',
      multipart: 'multipart/form-data',
      xml: 'application/xml',
      urlencoded: 'application/x-www-form-urlencoded',
    };
    return shorthands[type.toLowerCase()] ?? `*/${type.toLowerCase()}`;
  }

  // -------------------------------------------------------------------------
  // Content negotiation
  // -------------------------------------------------------------------------

  /**
   * Get parsed Accept header entries, sorted by quality.
   */
  get acceptTypes(): ContentType[] {
    return parseAccept(this.accept);
  }

  /**
   * Negotiate the best content type to respond with.
   * Returns the best match from the provided types, or false.
   */
  accepts(...types: string[]): string | false {
    const accepted = this.acceptTypes;
    if (accepted.length === 0) return types[0] ?? false;

    for (const accept of accepted) {
      const acceptFull = `${accept.type}/${accept.subtype}`;
      for (const type of types) {
        const normalized = this._normalizeType(type);
        if (acceptFull === '*/*') return normalized;
        if (acceptFull === `${normalized.split('/')[0]}/*`) return normalized;
        if (acceptFull === normalized) return normalized;
      }
    }
    return false;
  }

  /**
   * Check if the response can be compressed based on Accept-Encoding.
   */
  acceptsEncoding(encoding: string): boolean {
    const ae = this.acceptEncoding;
    if (!ae) return false;
    return ae.includes(encoding) || ae.includes('*');
  }

  // -------------------------------------------------------------------------
  // IP address
  // -------------------------------------------------------------------------

  /**
   * Client IP address. Respects trustProxy setting.
   */
  get ip(): string {
    return extractIp(this._raw, this._trustProxy);
  }

  /**
   * Array of IP addresses from X-Forwarded-For (closest client first).
   */
  get ips(): string[] {
    const xForwardedFor = this.getHeaderString('x-forwarded-for');
    if (!xForwardedFor) return [this._raw.socket?.remoteAddress ?? '127.0.0.1'];
    return xForwardedFor.split(',').map((s) => s.trim());
  }

  // -------------------------------------------------------------------------
  // Protocol / Security
  // -------------------------------------------------------------------------

  /** Whether the connection is secure (HTTPS) */
  get secure(): boolean {
    return (
      (this._raw.socket as { encrypted?: boolean }).encrypted === true ||
      this.getHeaderString('x-forwarded-proto') === 'https'
    );
  }

  /** Protocol: 'http' or 'https' */
  get protocol(): string {
    return this.secure ? 'https' : 'http';
  }

  // -------------------------------------------------------------------------
  // Range requests
  // -------------------------------------------------------------------------

  /**
   * Parse the Range header for a resource of the given size.
   */
  range(size: number): RangeParseResult | null {
    const rangeHeader = this.getHeaderString('range');
    if (!rangeHeader) return null;
    return parseRange(rangeHeader, size);
  }

  // -------------------------------------------------------------------------
  // Freshness
  // -------------------------------------------------------------------------

  /**
   * Check request freshness against ETag and Last-Modified.
   */
  isFresh(etag?: string, lastModified?: Date): boolean {
    const method = this.method;
    if (method !== 'GET' && method !== 'HEAD') return false;

    const ifNoneMatch = this.getHeaderString('if-none-match');
    if (ifNoneMatch && etag) {
      if (ifNoneMatch === '*') return true;
      const etags = ifNoneMatch.split(',').map((e) => e.trim().replace(/^W\//, ''));
      const cleanEtag = etag.replace(/^W\//, '').replace(/"/g, '');
      if (etags.some((e) => e.replace(/"/g, '') === cleanEtag)) return true;
    }

    const ifModifiedSince = this.getHeaderString('if-modified-since');
    if (ifModifiedSince && lastModified) {
      const since = new Date(ifModifiedSince).getTime();
      return lastModified.getTime() <= since;
    }

    return false;
  }

  // -------------------------------------------------------------------------
  // Misc
  // -------------------------------------------------------------------------

  /** Whether the request expects a JSON response (Accept: application/json) */
  get wantsJson(): boolean {
    return this.accepts('application/json', 'json') !== false;
  }

  /** Whether this is an XMLHttpRequest */
  get xhr(): boolean {
    return this.getHeaderString('x-requested-with')?.toLowerCase() === 'xmlhttprequest';
  }
}
