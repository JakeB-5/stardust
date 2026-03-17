/**
 * @stardust/ratelimit - RateLimiter Tests
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { RateLimiter } from '../limiter.js';
import { MemoryStore } from '../stores/memory.js';

describe('RateLimiter', () => {
  let store: MemoryStore;

  beforeEach(async () => {
    store = new MemoryStore();
    await store.clear();
  });

  // ---------------------------------------------------------------------------
  // Construction
  // ---------------------------------------------------------------------------

  it('creates a fixed-window limiter', () => {
    const limiter = new RateLimiter(
      { strategy: 'fixed-window', limit: 10, windowMs: 60_000 },
      { store },
    );
    expect(limiter.strategyName).toBe('fixed-window');
  });

  it('creates a sliding-window limiter', () => {
    const limiter = new RateLimiter(
      { strategy: 'sliding-window', limit: 10, windowMs: 60_000 },
      { store },
    );
    expect(limiter.strategyName).toBe('sliding-window');
  });

  it('creates a token-bucket limiter', () => {
    const limiter = new RateLimiter(
      { strategy: 'token-bucket', capacity: 10, refillRate: 1 },
      { store },
    );
    expect(limiter.strategyName).toBe('token-bucket');
  });

  it('creates a leaky-bucket limiter', () => {
    const limiter = new RateLimiter(
      { strategy: 'leaky-bucket', capacity: 10, leakRate: 1 },
      { store },
    );
    expect(limiter.strategyName).toBe('leaky-bucket');
  });

  it('uses MemoryStore by default', () => {
    const limiter = new RateLimiter({ strategy: 'fixed-window', limit: 5, windowMs: 60_000 });
    expect(limiter.getStore()).toBeDefined();
  });

  // ---------------------------------------------------------------------------
  // check()
  // ---------------------------------------------------------------------------

  it('check returns allowed=true when under limit', async () => {
    const limiter = new RateLimiter(
      { strategy: 'fixed-window', limit: 5, windowMs: 60_000 },
      { store },
    );
    const result = await limiter.check('key1');
    expect(result.allowed).toBe(true);
  });

  it('check does not consume tokens', async () => {
    const limiter = new RateLimiter(
      { strategy: 'fixed-window', limit: 5, windowMs: 60_000 },
      { store },
    );
    await limiter.check('key1');
    await limiter.check('key1');
    const status = await limiter.getStatus('key1');
    expect(status.consumed).toBe(0);
  });

  // ---------------------------------------------------------------------------
  // consume()
  // ---------------------------------------------------------------------------

  it('consume allows requests within limit', async () => {
    const limiter = new RateLimiter(
      { strategy: 'fixed-window', limit: 3, windowMs: 60_000 },
      { store },
    );
    for (let i = 0; i < 3; i++) {
      const r = await limiter.consume('key1');
      expect(r.allowed).toBe(true);
    }
  });

  it('consume blocks when limit exceeded', async () => {
    const limiter = new RateLimiter(
      { strategy: 'fixed-window', limit: 3, windowMs: 60_000 },
      { store },
    );
    for (let i = 0; i < 3; i++) {
      await limiter.consume('key1');
    }
    const r = await limiter.consume('key1');
    expect(r.allowed).toBe(false);
  });

  it('consume result has limit, remaining, resetAt', async () => {
    const limiter = new RateLimiter(
      { strategy: 'fixed-window', limit: 5, windowMs: 60_000 },
      { store },
    );
    const r = await limiter.consume('key1');
    expect(r.limit).toBe(5);
    expect(r.remaining).toBeDefined();
    expect(r.resetAt).toBeGreaterThan(Date.now() - 1000);
  });

  // ---------------------------------------------------------------------------
  // reset()
  // ---------------------------------------------------------------------------

  it('reset clears the limit state', async () => {
    const limiter = new RateLimiter(
      { strategy: 'fixed-window', limit: 3, windowMs: 60_000 },
      { store },
    );
    for (let i = 0; i < 3; i++) {
      await limiter.consume('key1');
    }
    await limiter.reset('key1');
    const r = await limiter.consume('key1');
    expect(r.allowed).toBe(true);
  });

  // ---------------------------------------------------------------------------
  // getStatus()
  // ---------------------------------------------------------------------------

  it('getStatus returns key and strategy', async () => {
    const limiter = new RateLimiter(
      { strategy: 'fixed-window', limit: 5, windowMs: 60_000 },
      { store },
    );
    const status = await limiter.getStatus('key1');
    expect(status.key).toBe('key1');
    expect(status.strategy).toBe('fixed-window');
  });

  it('getStatus returns consumed after consuming', async () => {
    const limiter = new RateLimiter(
      { strategy: 'fixed-window', limit: 5, windowMs: 60_000 },
      { store },
    );
    await limiter.consume('key1');
    await limiter.consume('key1');
    const status = await limiter.getStatus('key1');
    expect(status.consumed).toBe(2);
  });

  it('getStatus remaining is limit - consumed', async () => {
    const limiter = new RateLimiter(
      { strategy: 'fixed-window', limit: 5, windowMs: 60_000 },
      { store },
    );
    await limiter.consume('key1');
    const status = await limiter.getStatus('key1');
    expect(status.remaining).toBe(4);
  });

  // ---------------------------------------------------------------------------
  // Key prefix
  // ---------------------------------------------------------------------------

  it('respects keyPrefix for namespacing', async () => {
    const limiter1 = new RateLimiter(
      { strategy: 'fixed-window', limit: 2, windowMs: 60_000 },
      { store, keyPrefix: 'ns1' },
    );
    const limiter2 = new RateLimiter(
      { strategy: 'fixed-window', limit: 2, windowMs: 60_000 },
      { store, keyPrefix: 'ns2' },
    );
    await limiter1.consume('key1');
    await limiter1.consume('key1');
    // ns2 should still be fresh
    const r = await limiter2.consume('key1');
    expect(r.allowed).toBe(true);
  });
});
