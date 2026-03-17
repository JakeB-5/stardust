/**
 * @stardust/ratelimit - Fixed Window Strategy
 *
 * Counts requests within a fixed time window. The window resets at a fixed
 * interval (e.g., every minute on the minute). Simple but can allow burst
 * traffic at window boundaries.
 */

import type { RateLimitStore, RateLimitResult, FixedWindowOptions } from '../types.js';

export class FixedWindowStrategy {
  readonly name = 'fixed-window' as const;

  constructor(
    private readonly options: FixedWindowOptions,
    private readonly store: RateLimitStore,
    private readonly keyPrefix: string,
  ) {}

  async check(key: string): Promise<RateLimitResult> {
    const storeKey = `${this.keyPrefix}:fw:${key}`;
    const now = Date.now();
    const windowStart = Math.floor(now / this.options.windowMs) * this.options.windowMs;
    const resetAt = windowStart + this.options.windowMs;

    const entry = await this.store.get(storeKey);

    // If no entry or window has passed, treat as fresh
    if (!entry || entry.resetAt <= now) {
      const remaining = this.options.limit - 1;
      return {
        allowed: true,
        remaining,
        limit: this.options.limit,
        resetAt,
        retryAfter: 0,
      };
    }

    const consumed = entry.count;
    const remaining = Math.max(0, this.options.limit - consumed);
    const allowed = consumed < this.options.limit;

    return {
      allowed,
      remaining: allowed ? remaining - 1 : 0,
      limit: this.options.limit,
      resetAt: entry.resetAt,
      retryAfter: allowed ? 0 : Math.max(0, entry.resetAt - now),
    };
  }

  async consume(key: string): Promise<RateLimitResult> {
    const storeKey = `${this.keyPrefix}:fw:${key}`;
    const now = Date.now();
    const windowStart = Math.floor(now / this.options.windowMs) * this.options.windowMs;
    const resetAt = windowStart + this.options.windowMs;
    const ttl = resetAt - now + 1000;

    const entry = await this.store.get(storeKey);

    let count: number;
    let effectiveResetAt: number;

    if (!entry || entry.resetAt <= now) {
      // Fresh window
      count = 1;
      effectiveResetAt = resetAt;
    } else {
      count = entry.count + 1;
      effectiveResetAt = entry.resetAt;
    }

    const allowed = count <= this.options.limit;
    const remaining = Math.max(0, this.options.limit - count);

    await this.store.set(
      storeKey,
      { count, resetAt: effectiveResetAt },
      ttl,
    );

    return {
      allowed,
      remaining,
      limit: this.options.limit,
      resetAt: effectiveResetAt,
      retryAfter: allowed ? 0 : Math.max(0, effectiveResetAt - now),
    };
  }

  async reset(key: string): Promise<void> {
    const storeKey = `${this.keyPrefix}:fw:${key}`;
    await this.store.delete(storeKey);
  }

  async getStatus(key: string): Promise<{
    consumed: number;
    remaining: number;
    resetAt: number;
  }> {
    const storeKey = `${this.keyPrefix}:fw:${key}`;
    const now = Date.now();
    const windowStart = Math.floor(now / this.options.windowMs) * this.options.windowMs;
    const resetAt = windowStart + this.options.windowMs;

    const entry = await this.store.get(storeKey);

    if (!entry || entry.resetAt <= now) {
      return { consumed: 0, remaining: this.options.limit, resetAt };
    }

    const consumed = entry.count;
    return {
      consumed,
      remaining: Math.max(0, this.options.limit - consumed),
      resetAt: entry.resetAt,
    };
  }
}
