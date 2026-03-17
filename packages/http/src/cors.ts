/**
 * @stardust/http - CORS Middleware
 *
 * Cross-Origin Resource Sharing middleware with full configuration support.
 * Handles simple requests and preflight OPTIONS requests.
 */

import type { Middleware } from './middleware.js';
import type { Context } from './context.js';
import type { CorsOptions } from './types.js';

// ---------------------------------------------------------------------------
// Default options
// ---------------------------------------------------------------------------

const DEFAULT_METHODS = ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE'];
const DEFAULT_OPTIONS_STATUS = 204;

// ---------------------------------------------------------------------------
// Origin resolution
// ---------------------------------------------------------------------------

function resolveOrigin(
  requestOrigin: string | undefined,
  origin: CorsOptions['origin'],
): string | false {
  if (!requestOrigin) return false;

  if (origin === true || origin === undefined) {
    return requestOrigin;
  }

  if (origin === false) {
    return false;
  }

  if (origin === '*') {
    return '*';
  }

  if (typeof origin === 'string') {
    return origin === requestOrigin ? origin : false;
  }

  if (origin instanceof RegExp) {
    return origin.test(requestOrigin) ? requestOrigin : false;
  }

  if (Array.isArray(origin)) {
    for (const o of origin) {
      if (typeof o === 'string' && o === requestOrigin) return requestOrigin;
      if (o instanceof RegExp && o.test(requestOrigin)) return requestOrigin;
    }
    return false;
  }

  if (typeof origin === 'function') {
    const result = origin(requestOrigin);
    if (result === true) return requestOrigin;
    if (result === false) return false;
    return result as string;
  }

  return false;
}

// ---------------------------------------------------------------------------
// Header normalization helpers
// ---------------------------------------------------------------------------

function normalizeList(val: string | string[] | undefined): string | undefined {
  if (val === undefined) return undefined;
  if (Array.isArray(val)) return val.join(', ');
  return val;
}

// ---------------------------------------------------------------------------
// CORS middleware factory
// ---------------------------------------------------------------------------

/**
 * Create a CORS middleware with the given options.
 *
 * @example
 * // Allow all origins
 * app.use(cors());
 *
 * // Allow specific origin
 * app.use(cors({ origin: 'https://example.com', credentials: true }));
 *
 * // Dynamic origin
 * app.use(cors({ origin: (o) => o.endsWith('.myapp.com') }));
 */
export function cors(options: CorsOptions = {}): Middleware {
  const {
    origin = true,
    methods = DEFAULT_METHODS,
    allowedHeaders,
    exposedHeaders,
    credentials = false,
    maxAge,
    preflightContinue = false,
    optionsSuccessStatus = DEFAULT_OPTIONS_STATUS,
  } = options;

  const methodsStr = normalizeList(methods) ?? DEFAULT_METHODS.join(', ');
  const exposedHeadersStr = normalizeList(exposedHeaders);

  return async function corsMiddleware(ctx: Context, next: () => Promise<void>): Promise<void> {
    const requestOrigin = ctx.request.origin;
    const resolvedOrigin = resolveOrigin(requestOrigin, origin);

    // If origin is not allowed, skip CORS headers entirely
    if (resolvedOrigin === false && requestOrigin !== undefined) {
      await next();
      return;
    }

    const res = ctx.response;

    // Set Access-Control-Allow-Origin
    if (resolvedOrigin) {
      res.setHeader('Access-Control-Allow-Origin', resolvedOrigin);
      // Vary by Origin unless wildcard
      if (resolvedOrigin !== '*') {
        res.vary('Origin');
      }
    }

    // Credentials
    if (credentials) {
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    }

    // Exposed headers
    if (exposedHeadersStr) {
      res.setHeader('Access-Control-Expose-Headers', exposedHeadersStr);
    }

    // Handle preflight
    if (ctx.method === 'OPTIONS') {
      // Access-Control-Allow-Methods
      res.setHeader('Access-Control-Allow-Methods', methodsStr);

      // Access-Control-Allow-Headers
      const reqHeaders = ctx.request.getHeaderString('access-control-request-headers');
      const allowHeaders =
        normalizeList(allowedHeaders) ??
        reqHeaders ??
        '';
      if (allowHeaders) {
        res.setHeader('Access-Control-Allow-Headers', allowHeaders);
        if (!allowedHeaders) {
          res.vary('Access-Control-Request-Headers');
        }
      }

      // Max age for preflight cache
      if (maxAge !== undefined) {
        res.setHeader('Access-Control-Max-Age', String(maxAge));
      }

      if (preflightContinue) {
        await next();
      } else {
        res.status(optionsSuccessStatus).end();
      }
      return;
    }

    await next();
  };
}
