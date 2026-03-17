/**
 * @stardust/ratelimit - Sliding Window Log Strategy
 *
 * Tracks individual request timestamps in a log and counts only those
 * within the current window. More accurate than fixed window but uses
 * more memory per key.
 */

import type { RateLimitStore, RateLimitResult, SlidingWindowOptions } from '../types.js';

export class SlidingWindowStrategy {
  readonly name = 'sliding-window' as const;

  constructor(
    private readonly options: SlidingWindowOptions,
    private readonly store: RateLimitStore,
    private readonly keyPrefix: string,
  ) {}

  async check(key: string): Promise<RateLimitResult> {
    const storeKey = `${this.keyPrefix}:sw:${key}`;
    const now = Date.now();
    const windowStart = now - this.options.windowMs;

    const entry = await this.store.get(storeKey);
    const timestamps = (entry?.timestamps ?? []).filter((t) => t > windowStart);

    const count = timestamps.length;
    const allowed = count < this.options.limit;
    const remaining = Math.max(0, this.options.limit - count - (allowed ? 1 : 0));

    // Reset time is when the oldest timestamp leaves the window
    const oldestInWindow = timestamps[0];
    const resetAt = oldestInWindow !== undefined ? oldestInWindow + this.options.windowMs : now + this.options.windowMs;

    return {
      allowed,
      remaining,
      limit: this.options.limit,
      resetAt,
      retryAfter: allowed ? 0 : Math.max(0, resetAt - now),
    };
  }

  async consume(key: string): Promise<RateLimitResult> {
    const storeKey = `${this.keyPrefix}:sw:${key}`;
    const now = Date.now();
    const windowStart = now - this.options.windowMs;

    const entry = await this.store.get(storeKey);
    const timestamps = (entry?.timestamps ?? []).filter((t) => t > windowStart);

    const count = timestamps.length;
    const allowed = count < this.options.limit;

    if (allowed) {
      timestamps.push(now);
    }

    const newCount = timestamps.length;
    const remaining = Math.max(0, this.options.limit - newCount);

    const oldestInWindow = timestamps[0];
    const resetAt = oldestInWindow !== undefined ? oldestInWindow + this.options.windowMs : now + this.options.windowMs;

    await this.store.set(
      storeKey,
      {
        count: newCount,
        resetAt,
        timestamps,
      },
      this.options.windowMs + 5000,
    );

    return {
      allowed,
      remaining,
      limit: this.options.limit,
      resetAt,
      retryAfter: allowed ? 0 : Math.max(0, resetAt - now),
    };
  }

  async reset(key: string): Promise<void> {
    const storeKey = `${this.keyPrefix}:sw:${key}`;
    await this.store.delete(storeKey);
  }

  async getStatus(key: string): Promise<{
    consumed: number;
    remaining: number;
    resetAt: number;
  }> {
    const storeKey = `${this.keyPrefix}:sw:${key}`;
    const now = Date.now();
    const windowStart = now - this.options.windowMs;

    const entry = await this.store.get(storeKey);
    const timestamps = (entry?.timestamps ?? []).filter((t) => t > windowStart);
    const consumed = timestamps.length;
    const oldestInWindow = timestamps[0];
    const resetAt = oldestInWindow !== undefined ? oldestInWindow + this.options.windowMs : now + this.options.windowMs;

    return {
      consumed,
      remaining: Math.max(0, this.options.limit - consumed),
      resetAt,
    };
  }
}
