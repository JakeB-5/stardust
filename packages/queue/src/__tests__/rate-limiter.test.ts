/**
 * Tests for QueueRateLimiter
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { QueueRateLimiter } from '../rate-limiter.js';

describe('QueueRateLimiter', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  // -------------------------------------------------------------------------
  // Construction
  // -------------------------------------------------------------------------

  it('throws for max <= 0', () => {
    expect(() => new QueueRateLimiter({ max: 0, duration: 1000 })).toThrow();
    expect(() => new QueueRateLimiter({ max: -1, duration: 1000 })).toThrow();
  });

  it('throws for duration <= 0', () => {
    expect(() => new QueueRateLimiter({ max: 10, duration: 0 })).toThrow();
  });

  // -------------------------------------------------------------------------
  // tryConsume
  // -------------------------------------------------------------------------

  it('allows up to max requests in the window', () => {
    const rl = new QueueRateLimiter({ max: 5, duration: 1000 });
    for (let i = 0; i < 5; i++) {
      expect(rl.tryConsume('job')).toBe(true);
    }
    // 6th should be denied
    expect(rl.tryConsume('job')).toBe(false);
  });

  it('starts with full bucket', () => {
    const rl = new QueueRateLimiter({ max: 3, duration: 1000 });
    expect(rl.availableTokens('job')).toBeCloseTo(3, 0);
  });

  it('refills tokens over time', () => {
    vi.useFakeTimers();
    const rl = new QueueRateLimiter({ max: 10, duration: 1000 });

    // Drain bucket
    for (let i = 0; i < 10; i++) rl.tryConsume('job');
    expect(rl.tryConsume('job')).toBe(false);

    // Advance half the window
    vi.advanceTimersByTime(500);
    // Should have ~5 tokens
    expect(rl.availableTokens('job')).toBeGreaterThanOrEqual(4);
    expect(rl.tryConsume('job')).toBe(true);
  });

  it('never exceeds max tokens', () => {
    vi.useFakeTimers();
    const rl = new QueueRateLimiter({ max: 5, duration: 1000 });
    vi.advanceTimersByTime(10000); // long time passes
    expect(rl.availableTokens('job')).toBeLessThanOrEqual(5);
  });

  // -------------------------------------------------------------------------
  // msUntilNextToken
  // -------------------------------------------------------------------------

  it('returns 0 when tokens are available', () => {
    const rl = new QueueRateLimiter({ max: 5, duration: 1000 });
    expect(rl.msUntilNextToken('job')).toBe(0);
  });

  it('returns positive ms when bucket is empty', () => {
    const rl = new QueueRateLimiter({ max: 5, duration: 1000 });
    for (let i = 0; i < 5; i++) rl.tryConsume('job');
    const ms = rl.msUntilNextToken('job');
    expect(ms).toBeGreaterThan(0);
    expect(ms).toBeLessThanOrEqual(200); // 1000ms / 5 tokens
  });

  // -------------------------------------------------------------------------
  // Group-based limiting
  // -------------------------------------------------------------------------

  it('tracks separate buckets per group', () => {
    const rl = new QueueRateLimiter({
      max: 2,
      duration: 1000,
      keyFn: (name) => name.split(':')[0],
    });

    // First group
    expect(rl.tryConsume('groupA:job')).toBe(true);
    expect(rl.tryConsume('groupA:job')).toBe(true);
    expect(rl.tryConsume('groupA:job')).toBe(false);

    // Second group is independent
    expect(rl.tryConsume('groupB:job')).toBe(true);
    expect(rl.tryConsume('groupB:job')).toBe(true);
    expect(rl.tryConsume('groupB:job')).toBe(false);
  });

  // -------------------------------------------------------------------------
  // reset / resetGroup
  // -------------------------------------------------------------------------

  it('reset() restores all buckets to full', () => {
    const rl = new QueueRateLimiter({ max: 3, duration: 1000 });
    for (let i = 0; i < 3; i++) rl.tryConsume('job');
    expect(rl.tryConsume('job')).toBe(false);

    rl.reset();
    expect(rl.tryConsume('job')).toBe(true);
  });

  it('resetGroup() restores only the specified bucket', () => {
    const rl = new QueueRateLimiter({ max: 2, duration: 1000 });
    rl.tryConsume('a');
    rl.tryConsume('a');
    rl.tryConsume('b');
    expect(rl.tryConsume('a')).toBe(false);
    expect(rl.tryConsume('b')).toBe(true);

    rl.resetGroup('a');
    expect(rl.tryConsume('a')).toBe(true);
  });

  // -------------------------------------------------------------------------
  // groups()
  // -------------------------------------------------------------------------

  it('groups() lists active bucket keys', () => {
    const rl = new QueueRateLimiter({ max: 5, duration: 1000 });
    rl.tryConsume('foo');
    rl.tryConsume('bar');
    expect(rl.groups()).toContain('__global__');
  });
});
