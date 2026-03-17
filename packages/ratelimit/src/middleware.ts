/**
 * @stardust/ratelimit - HTTP Middleware Factory
 *
 * Creates a rate limiting middleware that sets X-RateLimit-* headers
 * and returns 429 Too Many Requests when the limit is exceeded.
 */

import { RateLimiter } from './limiter.js';
import { MemoryStore } from './stores/memory.js';
import type {
  RateLimitMiddlewareOptions,
  IncomingRequest,
  OutgoingResponse,
  StrategyOptions,
} from './types.js';

// ---------------------------------------------------------------------------
// Default key extractor (IP-based)
// ---------------------------------------------------------------------------

function defaultKeyExtractor(req: IncomingRequest): string {
  // Check standard IP headers (for proxied requests)
  const forwardedFor = req.headers['x-forwarded-for'];
  if (forwardedFor) {
    const ips = Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor;
    const first = ips?.split(',')[0]?.trim();
    if (first) return first;
  }

  const realIp = req.headers['x-real-ip'];
  if (realIp) {
    return Array.isArray(realIp) ? (realIp[0] ?? 'unknown') : realIp;
  }

  if (req.ip) return req.ip;
  if (req.socket?.remoteAddress) return req.socket.remoteAddress;

  return 'unknown';
}

// ---------------------------------------------------------------------------
// Build StrategyOptions from middleware options
// ---------------------------------------------------------------------------

function buildStrategyOptions(options: RateLimitMiddlewareOptions): StrategyOptions {
  const strategy = options.strategy ?? 'fixed-window';

  switch (strategy) {
    case 'fixed-window': {
      const limit = (options as { limit?: number }).limit ?? 100;
      const windowMs = (options as { windowMs?: number }).windowMs ?? 60_000;
      return { strategy: 'fixed-window', limit, windowMs };
    }
    case 'sliding-window': {
      const limit = (options as { limit?: number }).limit ?? 100;
      const windowMs = (options as { windowMs?: number }).windowMs ?? 60_000;
      return { strategy: 'sliding-window', limit, windowMs };
    }
    case 'token-bucket': {
      const capacity = (options as { capacity?: number }).capacity ?? 100;
      const refillRate = (options as { refillRate?: number }).refillRate ?? 10;
      const initialTokens = (options as { initialTokens?: number }).initialTokens;
      return { strategy: 'token-bucket', capacity, refillRate, initialTokens };
    }
    case 'leaky-bucket': {
      const capacity = (options as { capacity?: number }).capacity ?? 100;
      const leakRate = (options as { leakRate?: number }).leakRate ?? 10;
      return { strategy: 'leaky-bucket', capacity, leakRate };
    }
    default: {
      const limit = (options as { limit?: number }).limit ?? 100;
      const windowMs = (options as { windowMs?: number }).windowMs ?? 60_000;
      return { strategy: 'fixed-window', limit, windowMs };
    }
  }
}

// ---------------------------------------------------------------------------
// Node.js-style middleware handler type
// ---------------------------------------------------------------------------

export type NextFunction = (err?: unknown) => void;
export type RateLimitMiddleware = (
  req: IncomingRequest,
  res: OutgoingResponse,
  next: NextFunction,
) => Promise<void>;

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

/**
 * Create a rate limiting middleware.
 *
 * @example
 * const limiter = rateLimit({ strategy: 'fixed-window', limit: 100, windowMs: 60_000 });
 * app.use(limiter);
 */
export function rateLimit(options: RateLimitMiddlewareOptions): RateLimitMiddleware {
  const strategyOptions = buildStrategyOptions(options);
  const store = options.store ?? new MemoryStore();
  const limiter = new RateLimiter(strategyOptions, {
    store,
    keyPrefix: options.keyPrefix ?? 'rl',
  });

  const keyExtractor = options.keyExtractor ?? defaultKeyExtractor;
  const message = options.message ?? 'Too Many Requests';
  const sendHeaders = options.headers !== false;

  return async function rateLimitMiddleware(
    req: IncomingRequest,
    res: OutgoingResponse,
    next: NextFunction,
  ): Promise<void> {
    // Allow skipping
    if (options.skip?.(req)) {
      next();
      return;
    }

    const key = keyExtractor(req);
    const result = await limiter.consume(key);

    if (sendHeaders) {
      res.setHeader('X-RateLimit-Limit', result.limit);
      res.setHeader('X-RateLimit-Remaining', result.remaining);
      res.setHeader('X-RateLimit-Reset', Math.ceil(result.resetAt / 1000));
    }

    if (!result.allowed) {
      options.onLimitReached?.(req, result);

      if (sendHeaders) {
        res.setHeader('Retry-After', Math.ceil(result.retryAfter / 1000));
      }

      if (!res.headersSent) {
        res.writeHead(429, {
          'Content-Type': 'application/json',
        });
        res.end(JSON.stringify({ error: message, retryAfter: Math.ceil(result.retryAfter / 1000) }));
      }
      return;
    }

    next();
  };
}

/**
 * Create a rate limiting middleware with per-route configuration.
 * Returns a higher-order function that creates middleware for specific routes.
 */
export function createRateLimiter(defaultOptions: RateLimitMiddlewareOptions) {
  return function forRoute(routeOptions?: Partial<RateLimitMiddlewareOptions>): RateLimitMiddleware {
    return rateLimit({ ...defaultOptions, ...routeOptions });
  };
}
