/**
 * @stardust/http - Body Parser Middleware
 *
 * Parses request bodies: JSON, URL-encoded, text, and raw binary.
 * Enforces size limits and content-type detection.
 */

import type { Middleware } from './middleware.js';
import type { Context } from './context.js';
import type { BodyParserOptions } from './types.js';
import { HttpError } from './context.js';

// ---------------------------------------------------------------------------
// Size parsing
// ---------------------------------------------------------------------------

function parseSize(limit: number | string): number {
  if (typeof limit === 'number') return limit;
  const match = /^(\d+(?:\.\d+)?)\s*(b|kb|mb|gb)?$/i.exec(limit.trim());
  if (!match) throw new Error(`Invalid size: ${limit}`);
  const value = parseFloat(match[1]!);
  const unit = (match[2] ?? 'b').toLowerCase();
  const units: Record<string, number> = {
    b: 1,
    kb: 1024,
    mb: 1024 * 1024,
    gb: 1024 * 1024 * 1024,
  };
  return Math.floor(value * (units[unit] ?? 1));
}

// ---------------------------------------------------------------------------
// Raw body reader with size limit
// ---------------------------------------------------------------------------

async function readBody(ctx: Context, maxBytes: number): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalSize = 0;

    const req = ctx.request.raw;

    req.on('data', (chunk: Buffer) => {
      totalSize += chunk.length;
      if (totalSize > maxBytes) {
        req.destroy();
        reject(new HttpError(413, `Request body exceeds ${maxBytes} bytes`));
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
    req.on('aborted', () => reject(new HttpError(400, 'Request aborted')));
  });
}

// ---------------------------------------------------------------------------
// Content-type matching
// ---------------------------------------------------------------------------

function matchContentType(contentType: string | undefined, types: string | string[]): boolean {
  if (!contentType) return false;
  const normalized = contentType.split(';')[0]!.trim().toLowerCase();
  const typeList = Array.isArray(types) ? types : [types];
  return typeList.some((t) => {
    const tn = t.toLowerCase().trim();
    if (tn === '*/*') return true;
    if (tn.endsWith('/*')) {
      return normalized.startsWith(tn.slice(0, -2));
    }
    return normalized === tn || normalized.includes(tn);
  });
}

// ---------------------------------------------------------------------------
// JSON body parser
// ---------------------------------------------------------------------------

/**
 * Parse JSON request bodies.
 *
 * @example
 * app.use(jsonParser());
 * app.use(jsonParser({ limit: '5mb', strict: true }));
 */
export function jsonParser(options: BodyParserOptions = {}): Middleware {
  const limit = parseSize(options.limit ?? '1mb');
  const types = options.type ?? ['application/json', 'application/*+json'];
  const strict = options.strict ?? true;

  return async function jsonParserMiddleware(
    ctx: Context,
    next: () => Promise<void>,
  ): Promise<void> {
    if (ctx.request.bodyParsed) {
      await next();
      return;
    }

    const contentType = ctx.request.contentType;
    if (!matchContentType(contentType, types)) {
      await next();
      return;
    }

    const buf = await readBody(ctx, limit);
    const text = buf.toString(options.encoding ?? 'utf-8');

    if (text.length === 0) {
      ctx.request.setBody(undefined);
      await next();
      return;
    }

    try {
      const parsed = JSON.parse(text) as unknown;
      if (strict && typeof parsed !== 'object') {
        throw new HttpError(400, 'JSON body must be an object or array');
      }
      ctx.request.setBody(parsed);
    } catch (err) {
      if (err instanceof HttpError) throw err;
      throw new HttpError(400, `Invalid JSON: ${err instanceof Error ? err.message : String(err)}`);
    }

    await next();
  };
}

// ---------------------------------------------------------------------------
// URL-encoded body parser
// ---------------------------------------------------------------------------

/**
 * Parse application/x-www-form-urlencoded request bodies.
 *
 * @example
 * app.use(urlencodedParser());
 */
export function urlencodedParser(options: BodyParserOptions = {}): Middleware {
  const limit = parseSize(options.limit ?? '1mb');
  const types = options.type ?? 'application/x-www-form-urlencoded';

  return async function urlencodedParserMiddleware(
    ctx: Context,
    next: () => Promise<void>,
  ): Promise<void> {
    if (ctx.request.bodyParsed) {
      await next();
      return;
    }

    const contentType = ctx.request.contentType;
    if (!matchContentType(contentType, types)) {
      await next();
      return;
    }

    const buf = await readBody(ctx, limit);
    const text = buf.toString(options.encoding ?? 'utf-8');

    const result: Record<string, string | string[]> = {};
    const params = new URLSearchParams(text);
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

    ctx.request.setBody(result);
    await next();
  };
}

// ---------------------------------------------------------------------------
// Text body parser
// ---------------------------------------------------------------------------

/**
 * Parse text/plain request bodies.
 *
 * @example
 * app.use(textParser());
 */
export function textParser(options: BodyParserOptions = {}): Middleware {
  const limit = parseSize(options.limit ?? '1mb');
  const types = options.type ?? 'text/plain';

  return async function textParserMiddleware(
    ctx: Context,
    next: () => Promise<void>,
  ): Promise<void> {
    if (ctx.request.bodyParsed) {
      await next();
      return;
    }

    const contentType = ctx.request.contentType;
    if (!matchContentType(contentType, types)) {
      await next();
      return;
    }

    const buf = await readBody(ctx, limit);
    const text = buf.toString(options.encoding ?? 'utf-8');
    ctx.request.setBody(text);
    await next();
  };
}

// ---------------------------------------------------------------------------
// Raw body parser
// ---------------------------------------------------------------------------

/**
 * Read raw request body as a Buffer.
 *
 * @example
 * app.use(rawParser());
 */
export function rawParser(options: BodyParserOptions = {}): Middleware {
  const limit = parseSize(options.limit ?? '1mb');
  const types = options.type ?? 'application/octet-stream';

  return async function rawParserMiddleware(
    ctx: Context,
    next: () => Promise<void>,
  ): Promise<void> {
    if (ctx.request.bodyParsed) {
      await next();
      return;
    }

    const contentType = ctx.request.contentType;
    if (!matchContentType(contentType, types)) {
      await next();
      return;
    }

    const buf = await readBody(ctx, limit);
    ctx.request.setBody(buf);
    await next();
  };
}

// ---------------------------------------------------------------------------
// Combined body parser
// ---------------------------------------------------------------------------

/**
 * Combined body parser that handles JSON, URL-encoded, text, and raw bodies
 * based on Content-Type.
 *
 * @example
 * app.use(bodyParser());
 * app.use(bodyParser({ limit: '5mb' }));
 */
export function bodyParser(options: BodyParserOptions = {}): Middleware {
  const jsonMw = jsonParser(options);
  const urlencodedMw = urlencodedParser(options);
  const textMw = textParser(options);
  const rawMw = rawParser(options);

  return async function bodyParserMiddleware(
    ctx: Context,
    next: () => Promise<void>,
  ): Promise<void> {
    const contentType = ctx.request.contentType ?? '';

    if (matchContentType(contentType, ['application/json', 'application/*+json'])) {
      await jsonMw(ctx, next);
    } else if (matchContentType(contentType, 'application/x-www-form-urlencoded')) {
      await urlencodedMw(ctx, next);
    } else if (matchContentType(contentType, 'text/*')) {
      await textMw(ctx, next);
    } else if (contentType) {
      await rawMw(ctx, next);
    } else {
      await next();
    }
  };
}
