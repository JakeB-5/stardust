/**
 * Tests for backoff strategies
 */

import { describe, it, expect } from 'vitest';
import {
  FixedBackoff,
  ExponentialBackoff,
  LinearBackoff,
  CustomBackoff,
  createBackoff,
} from '../backoff.js';

describe('FixedBackoff', () => {
  it('returns the same delay for all attempts', () => {
    const b = new FixedBackoff({ delay: 2000 });
    expect(b.delay(1)).toBe(2000);
    expect(b.delay(2)).toBe(2000);
    expect(b.delay(10)).toBe(2000);
  });

  it('uses default delay of 1000ms', () => {
    const b = new FixedBackoff();
    expect(b.delay(1)).toBe(1000);
  });

  it('describes itself', () => {
    const b = new FixedBackoff({ delay: 500 });
    expect(b.describe()).toContain('500');
    expect(b.describe()).toContain('Fixed');
  });
});

describe('ExponentialBackoff', () => {
  it('doubles delay with each attempt (no jitter)', () => {
    const b = new ExponentialBackoff({ initialDelay: 100, factor: 2, jitter: false });
    expect(b.delay(1)).toBe(100);
    expect(b.delay(2)).toBe(200);
    expect(b.delay(3)).toBe(400);
    expect(b.delay(4)).toBe(800);
  });

  it('respects maxDelay cap', () => {
    const b = new ExponentialBackoff({ initialDelay: 100, maxDelay: 300, jitter: false });
    expect(b.delay(1)).toBe(100);
    expect(b.delay(2)).toBe(200);
    expect(b.delay(3)).toBe(300); // capped
    expect(b.delay(10)).toBe(300); // still capped
  });

  it('applies jitter within ±25%', () => {
    const b = new ExponentialBackoff({ initialDelay: 1000, factor: 2, jitter: true });
    // Run many times, all values should be within ±25% of base
    for (let i = 0; i < 100; i++) {
      const d = b.delay(1);
      expect(d).toBeGreaterThanOrEqual(750);
      expect(d).toBeLessThanOrEqual(1250);
    }
  });

  it('uses default factor of 2', () => {
    const b = new ExponentialBackoff({ initialDelay: 100, jitter: false });
    expect(b.delay(2)).toBe(200);
    expect(b.delay(3)).toBe(400);
  });

  it('describes itself', () => {
    const b = new ExponentialBackoff({ initialDelay: 100 });
    expect(b.describe()).toContain('Exponential');
  });
});

describe('LinearBackoff', () => {
  it('increases delay linearly', () => {
    const b = new LinearBackoff({ initialDelay: 1000, increment: 500, jitter: false });
    expect(b.delay(1)).toBe(1000);
    expect(b.delay(2)).toBe(1500);
    expect(b.delay(3)).toBe(2000);
    expect(b.delay(4)).toBe(2500);
  });

  it('respects maxDelay cap', () => {
    const b = new LinearBackoff({ initialDelay: 1000, increment: 1000, maxDelay: 2500, jitter: false });
    expect(b.delay(3)).toBe(2500); // would be 3000, capped at 2500
    expect(b.delay(10)).toBe(2500);
  });

  it('uses defaults', () => {
    const b = new LinearBackoff({ jitter: false });
    expect(b.delay(1)).toBe(1000);
    expect(b.delay(2)).toBe(2000);
  });

  it('applies jitter within ±10%', () => {
    const b = new LinearBackoff({ initialDelay: 1000, increment: 0, jitter: true });
    for (let i = 0; i < 100; i++) {
      const d = b.delay(1);
      expect(d).toBeGreaterThanOrEqual(900);
      expect(d).toBeLessThanOrEqual(1100);
    }
  });

  it('describes itself', () => {
    const b = new LinearBackoff();
    expect(b.describe()).toContain('Linear');
  });
});

describe('CustomBackoff', () => {
  it('delegates to user function', () => {
    const b = new CustomBackoff({ fn: (n) => n * n * 100 });
    expect(b.delay(1)).toBe(100);
    expect(b.delay(2)).toBe(400);
    expect(b.delay(3)).toBe(900);
  });

  it('never returns negative values', () => {
    const b = new CustomBackoff({ fn: () => -999 });
    expect(b.delay(1)).toBe(0);
  });

  it('includes custom label in describe()', () => {
    const b = new CustomBackoff({ fn: () => 100, label: 'my-strategy' });
    expect(b.describe()).toContain('my-strategy');
  });

  it('uses default label when none provided', () => {
    const b = new CustomBackoff({ fn: () => 100 });
    expect(b.describe()).toContain('custom');
  });
});

describe('createBackoff', () => {
  it('creates FixedBackoff', () => {
    const b = createBackoff({ type: 'fixed', delay: 500 });
    expect(b.delay(1)).toBe(500);
    expect(b.delay(5)).toBe(500);
  });

  it('creates ExponentialBackoff', () => {
    const b = createBackoff({ type: 'exponential', initialDelay: 100, factor: 2, jitter: false });
    expect(b.delay(1)).toBe(100);
    expect(b.delay(2)).toBe(200);
  });

  it('creates LinearBackoff', () => {
    const b = createBackoff({ type: 'linear', initialDelay: 200, jitter: false });
    expect(b.delay(1)).toBe(200);
  });

  it('creates CustomBackoff', () => {
    const b = createBackoff({ type: 'custom', customFn: (n) => n * 300 });
    expect(b.delay(2)).toBe(600);
  });

  it('throws for CustomBackoff without customFn', () => {
    expect(() => createBackoff({ type: 'custom' })).toThrow();
  });
});
