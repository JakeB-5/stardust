/**
 * @stardust/ratelimit - Middleware Tests
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { rateLimit, createRateLimiter } from '../middleware.js';
import { MemoryStore } from '../stores/memory.js';
import type { IncomingRequest, OutgoingResponse } from '../types.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeReq(overrides: Partial<IncomingRequest> = {}): IncomingRequest {
  return {
    method: 'GET',
    url: '/test',
    headers: {},
    socket: { remoteAddress: '127.0.0.1' },
    ...overrides,
  };
}

function makeRes(): OutgoingResponse & {
  headers: Record<string, string | number>;
  statusCode: number;
  body: string;
} {
  const res = {
    headers: {} as Record<string, string | number>,
    statusCode: 200,
    body: '',
    headersSent: false,
    setHeader(name: string, value: string | number) {
      this.headers[name] = value;
    },
    writeHead(code: number, hdrs?: Record<string, string | number>) {
      this.statusCode = code;
      this.headersSent = true;
      if (hdrs) {
        for (const [k, v] of Object.entries(hdrs)) {
          this.headers[k] = v;
        }
      }
    },
    end(body = '') {
      this.body = body;
    },
  };
  return res;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('rateLimit middleware', () => {
  let store: MemoryStore;

  beforeEach(async () => {
    store = new MemoryStore();
    await store.clear();
  });

  it('calls next() when under limit', async () => {
    const middleware = rateLimit({ strategy: 'fixed-window', limit: 5, windowMs: 60_000, store });
    const next = vi.fn();
    await middleware(makeReq(), makeRes(), next);
    expect(next).toHaveBeenCalledOnce();
  });

  it('sets X-RateLimit-Limit header', async () => {
    const middleware = rateLimit({ strategy: 'fixed-window', limit: 5, windowMs: 60_000, store });
    const res = makeRes();
    await middleware(makeReq(), res, vi.fn());
    expect(res.headers['X-RateLimit-Limit']).toBe(5);
  });

  it('sets X-RateLimit-Remaining header', async () => {
    const middleware = rateLimit({ strategy: 'fixed-window', limit: 5, windowMs: 60_000, store });
    const res = makeRes();
    await middleware(makeReq(), res, vi.fn());
    expect(res.headers['X-RateLimit-Remaining']).toBeDefined();
  });

  it('sets X-RateLimit-Reset header', async () => {
    const middleware = rateLimit({ strategy: 'fixed-window', limit: 5, windowMs: 60_000, store });
    const res = makeRes();
    await middleware(makeReq(), res, vi.fn());
    expect(res.headers['X-RateLimit-Reset']).toBeGreaterThan(0);
  });

  it('returns 429 when limit exceeded', async () => {
    const middleware = rateLimit({ strategy: 'fixed-window', limit: 2, windowMs: 60_000, store });
    const req = makeReq();
    for (let i = 0; i < 2; i++) {
      await middleware(req, makeRes(), vi.fn());
    }
    const res = makeRes();
    const next = vi.fn();
    await middleware(req, res, next);
    expect(res.statusCode).toBe(429);
    expect(next).not.toHaveBeenCalled();
  });

  it('sets Retry-After header when blocked', async () => {
    const middleware = rateLimit({ strategy: 'fixed-window', limit: 1, windowMs: 60_000, store });
    const req = makeReq();
    await middleware(req, makeRes(), vi.fn());
    const res = makeRes();
    await middleware(req, res, vi.fn());
    expect(res.headers['Retry-After']).toBeGreaterThan(0);
  });

  it('does not call next when blocked', async () => {
    const middleware = rateLimit({ strategy: 'fixed-window', limit: 1, windowMs: 60_000, store });
    const req = makeReq();
    await middleware(req, makeRes(), vi.fn());
    const next = vi.fn();
    await middleware(req, makeRes(), next);
    expect(next).not.toHaveBeenCalled();
  });

  it('skips rate limiting when skip returns true', async () => {
    const middleware = rateLimit({
      strategy: 'fixed-window',
      limit: 0,
      windowMs: 60_000,
      store,
      skip: () => true,
    });
    const next = vi.fn();
    await middleware(makeReq(), makeRes(), next);
    expect(next).toHaveBeenCalledOnce();
  });

  it('uses custom key extractor', async () => {
    const middleware = rateLimit({
      strategy: 'fixed-window',
      limit: 1,
      windowMs: 60_000,
      store,
      keyExtractor: (req) => req.headers['x-user-id'] as string ?? 'anon',
    });
    const req1 = makeReq({ headers: { 'x-user-id': 'user-A' } });
    const req2 = makeReq({ headers: { 'x-user-id': 'user-B' } });
    await middleware(req1, makeRes(), vi.fn());
    // user-A is now exhausted, user-B should still be allowed
    const next = vi.fn();
    await middleware(req2, makeRes(), next);
    expect(next).toHaveBeenCalledOnce();
  });

  it('calls onLimitReached callback when blocked', async () => {
    const onLimitReached = vi.fn();
    const middleware = rateLimit({
      strategy: 'fixed-window',
      limit: 1,
      windowMs: 60_000,
      store,
      onLimitReached,
    });
    const req = makeReq();
    await middleware(req, makeRes(), vi.fn());
    await middleware(req, makeRes(), vi.fn());
    expect(onLimitReached).toHaveBeenCalledOnce();
  });

  it('omits headers when headers option is false', async () => {
    const middleware = rateLimit({
      strategy: 'fixed-window',
      limit: 5,
      windowMs: 60_000,
      store,
      headers: false,
    });
    const res = makeRes();
    await middleware(makeReq(), res, vi.fn());
    expect(res.headers['X-RateLimit-Limit']).toBeUndefined();
  });

  it('uses X-Forwarded-For header for key extraction', async () => {
    const middleware = rateLimit({ strategy: 'fixed-window', limit: 1, windowMs: 60_000, store });
    const req1 = makeReq({ headers: { 'x-forwarded-for': '1.2.3.4' } });
    const req2 = makeReq({ headers: { 'x-forwarded-for': '5.6.7.8' } });
    await middleware(req1, makeRes(), vi.fn());
    // 1.2.3.4 exhausted, 5.6.7.8 should still be allowed
    const next = vi.fn();
    await middleware(req2, makeRes(), next);
    expect(next).toHaveBeenCalledOnce();
  });

  it('returns JSON error body when blocked', async () => {
    const middleware = rateLimit({ strategy: 'fixed-window', limit: 1, windowMs: 60_000, store });
    const req = makeReq();
    await middleware(req, makeRes(), vi.fn());
    const res = makeRes();
    await middleware(req, res, vi.fn());
    const body = JSON.parse(res.body);
    expect(body.error).toBeDefined();
  });

  it('supports token-bucket strategy', async () => {
    const middleware = rateLimit({
      strategy: 'token-bucket',
      capacity: 3,
      refillRate: 1,
      store,
    });
    const next = vi.fn();
    await middleware(makeReq(), makeRes(), next);
    expect(next).toHaveBeenCalledOnce();
  });
});

describe('createRateLimiter', () => {
  it('creates per-route middleware', async () => {
    const store = new MemoryStore();
    await store.clear();
    const limiterFactory = createRateLimiter({
      strategy: 'fixed-window',
      limit: 5,
      windowMs: 60_000,
      store,
    });
    const middleware = limiterFactory({ limit: 2 });
    const next = vi.fn();
    await middleware(makeReq(), makeRes(), next);
    expect(next).toHaveBeenCalledOnce();
  });
});
