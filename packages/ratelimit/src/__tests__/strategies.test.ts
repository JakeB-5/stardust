/**
 * @stardust/ratelimit - Strategy Tests
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { FixedWindowStrategy } from '../strategies/fixed-window.js';
import { SlidingWindowStrategy } from '../strategies/sliding-window.js';
import { TokenBucketStrategy } from '../strategies/token-bucket.js';
import { LeakyBucketStrategy } from '../strategies/leaky-bucket.js';
import { MemoryStore } from '../stores/memory.js';

// ---------------------------------------------------------------------------
// Fixed Window
// ---------------------------------------------------------------------------

describe('FixedWindowStrategy', () => {
  let store: MemoryStore;
  let strategy: FixedWindowStrategy;

  beforeEach(async () => {
    store = new MemoryStore();
    strategy = new FixedWindowStrategy({ limit: 5, windowMs: 60_000 }, store, 'test');
    await store.clear();
  });

  it('allows requests within the limit', async () => {
    for (let i = 0; i < 5; i++) {
      const result = await strategy.consume('user1');
      expect(result.allowed).toBe(true);
    }
  });

  it('blocks the 6th request when limit is 5', async () => {
    for (let i = 0; i < 5; i++) {
      await strategy.consume('user1');
    }
    const result = await strategy.consume('user1');
    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(0);
  });

  it('returns correct remaining count', async () => {
    const r1 = await strategy.consume('user1');
    expect(r1.remaining).toBe(4);
    const r2 = await strategy.consume('user1');
    expect(r2.remaining).toBe(3);
  });

  it('returns correct limit', async () => {
    const result = await strategy.consume('user1');
    expect(result.limit).toBe(5);
  });

  it('provides non-zero retryAfter when blocked', async () => {
    for (let i = 0; i < 5; i++) {
      await strategy.consume('user1');
    }
    const result = await strategy.consume('user1');
    expect(result.retryAfter).toBeGreaterThan(0);
  });

  it('tracks different keys independently', async () => {
    for (let i = 0; i < 5; i++) {
      await strategy.consume('user1');
    }
    const result = await strategy.consume('user2');
    expect(result.allowed).toBe(true);
  });

  it('check does not consume a token', async () => {
    await strategy.consume('user1');
    await strategy.check('user1');
    const status = await strategy.getStatus('user1');
    expect(status.consumed).toBe(1);
  });

  it('reset clears state for a key', async () => {
    for (let i = 0; i < 5; i++) {
      await strategy.consume('user1');
    }
    await strategy.reset('user1');
    const result = await strategy.consume('user1');
    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(4);
  });

  it('getStatus returns correct consumed count', async () => {
    await strategy.consume('user1');
    await strategy.consume('user1');
    const status = await strategy.getStatus('user1');
    expect(status.consumed).toBe(2);
    expect(status.remaining).toBe(3);
  });
});

// ---------------------------------------------------------------------------
// Sliding Window
// ---------------------------------------------------------------------------

describe('SlidingWindowStrategy', () => {
  let store: MemoryStore;
  let strategy: SlidingWindowStrategy;

  beforeEach(async () => {
    store = new MemoryStore();
    strategy = new SlidingWindowStrategy({ limit: 5, windowMs: 60_000 }, store, 'test');
    await store.clear();
  });

  it('allows requests within the limit', async () => {
    for (let i = 0; i < 5; i++) {
      const result = await strategy.consume('user1');
      expect(result.allowed).toBe(true);
    }
  });

  it('blocks once limit is reached', async () => {
    for (let i = 0; i < 5; i++) {
      await strategy.consume('user1');
    }
    const result = await strategy.consume('user1');
    expect(result.allowed).toBe(false);
  });

  it('tracks timestamps for sliding calculation', async () => {
    const r1 = await strategy.consume('user1');
    expect(r1.allowed).toBe(true);
    expect(r1.remaining).toBe(4);
  });

  it('tracks different keys independently', async () => {
    for (let i = 0; i < 5; i++) {
      await strategy.consume('user1');
    }
    const result = await strategy.consume('user2');
    expect(result.allowed).toBe(true);
  });

  it('reset clears sliding window state', async () => {
    for (let i = 0; i < 5; i++) {
      await strategy.consume('user1');
    }
    await strategy.reset('user1');
    const result = await strategy.consume('user1');
    expect(result.allowed).toBe(true);
  });

  it('check does not mutate state', async () => {
    await strategy.consume('user1');
    const before = await strategy.getStatus('user1');
    await strategy.check('user1');
    const after = await strategy.getStatus('user1');
    expect(after.consumed).toBe(before.consumed);
  });

  it('returns retryAfter > 0 when blocked', async () => {
    for (let i = 0; i < 5; i++) {
      await strategy.consume('user1');
    }
    const result = await strategy.consume('user1');
    expect(result.retryAfter).toBeGreaterThan(0);
  });

  it('getStatus returns correct remaining', async () => {
    await strategy.consume('user1');
    await strategy.consume('user1');
    await strategy.consume('user1');
    const status = await strategy.getStatus('user1');
    expect(status.remaining).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// Token Bucket
// ---------------------------------------------------------------------------

describe('TokenBucketStrategy', () => {
  let store: MemoryStore;
  let strategy: TokenBucketStrategy;

  beforeEach(async () => {
    store = new MemoryStore();
    strategy = new TokenBucketStrategy(
      { capacity: 5, refillRate: 1, initialTokens: 5 },
      store,
      'test',
    );
    await store.clear();
  });

  it('allows requests when bucket has tokens', async () => {
    const result = await strategy.consume('user1');
    expect(result.allowed).toBe(true);
  });

  it('blocks when bucket is empty', async () => {
    for (let i = 0; i < 5; i++) {
      await strategy.consume('user1');
    }
    const result = await strategy.consume('user1');
    expect(result.allowed).toBe(false);
  });

  it('returns remaining tokens', async () => {
    const r1 = await strategy.consume('user1');
    expect(r1.remaining).toBe(4);
    const r2 = await strategy.consume('user1');
    expect(r2.remaining).toBe(3);
  });

  it('limit reflects capacity', async () => {
    const result = await strategy.consume('user1');
    expect(result.limit).toBe(5);
  });

  it('retryAfter is positive when blocked', async () => {
    for (let i = 0; i < 5; i++) {
      await strategy.consume('user1');
    }
    const result = await strategy.consume('user1');
    expect(result.retryAfter).toBeGreaterThan(0);
  });

  it('reset restores full bucket', async () => {
    for (let i = 0; i < 5; i++) {
      await strategy.consume('user1');
    }
    await strategy.reset('user1');
    const result = await strategy.consume('user1');
    expect(result.allowed).toBe(true);
  });

  it('tracks different keys independently', async () => {
    for (let i = 0; i < 5; i++) {
      await strategy.consume('user1');
    }
    const result = await strategy.consume('user2');
    expect(result.allowed).toBe(true);
  });

  it('check does not consume tokens', async () => {
    await strategy.consume('user1');
    const before = await strategy.getStatus('user1');
    await strategy.check('user1');
    const after = await strategy.getStatus('user1');
    expect(after.remaining).toBe(before.remaining);
  });

  it('respects initialTokens option', async () => {
    const partialStrategy = new TokenBucketStrategy(
      { capacity: 10, refillRate: 1, initialTokens: 3 },
      store,
      'partial',
    );
    const r1 = await partialStrategy.consume('u1');
    expect(r1.remaining).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// Leaky Bucket
// ---------------------------------------------------------------------------

describe('LeakyBucketStrategy', () => {
  let store: MemoryStore;
  let strategy: LeakyBucketStrategy;

  beforeEach(async () => {
    store = new MemoryStore();
    strategy = new LeakyBucketStrategy(
      { capacity: 5, leakRate: 1 },
      store,
      'test',
    );
    await store.clear();
  });

  it('allows requests when queue has capacity', async () => {
    const result = await strategy.consume('user1');
    expect(result.allowed).toBe(true);
  });

  it('blocks when queue is full', async () => {
    for (let i = 0; i < 5; i++) {
      await strategy.consume('user1');
    }
    const result = await strategy.consume('user1');
    expect(result.allowed).toBe(false);
  });

  it('remaining decreases as queue fills', async () => {
    const r1 = await strategy.consume('user1');
    expect(r1.remaining).toBeGreaterThanOrEqual(0);
    expect(r1.remaining).toBeLessThanOrEqual(4);
  });

  it('limit reflects capacity', async () => {
    const result = await strategy.consume('user1');
    expect(result.limit).toBe(5);
  });

  it('retryAfter is positive when blocked', async () => {
    for (let i = 0; i < 5; i++) {
      await strategy.consume('user1');
    }
    const result = await strategy.consume('user1');
    expect(result.retryAfter).toBeGreaterThan(0);
  });

  it('reset clears queue state', async () => {
    for (let i = 0; i < 5; i++) {
      await strategy.consume('user1');
    }
    await strategy.reset('user1');
    const result = await strategy.consume('user1');
    expect(result.allowed).toBe(true);
  });

  it('tracks different keys independently', async () => {
    for (let i = 0; i < 5; i++) {
      await strategy.consume('user1');
    }
    const result = await strategy.consume('user2');
    expect(result.allowed).toBe(true);
  });

  it('check does not mutate queue', async () => {
    await strategy.consume('user1');
    const before = await strategy.getStatus('user1');
    await strategy.check('user1');
    const after = await strategy.getStatus('user1');
    expect(after.consumed).toBe(before.consumed);
  });

  it('getStatus returns consumed and remaining', async () => {
    await strategy.consume('user1');
    await strategy.consume('user1');
    const status = await strategy.getStatus('user1');
    expect(status.consumed).toBeGreaterThanOrEqual(0);
    expect(status.remaining).toBeGreaterThanOrEqual(0);
    expect(status.consumed + status.remaining).toBeLessThanOrEqual(5);
  });
});
