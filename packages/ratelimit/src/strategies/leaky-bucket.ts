/**
 * @stardust/ratelimit - Leaky Bucket Strategy
 *
 * Models a bucket with a fixed capacity that leaks (processes) requests at a
 * constant rate. Excess requests are rejected when the bucket is full.
 * Smooths out bursts and enforces a steady output rate.
 */

import type { RateLimitStore, RateLimitResult, LeakyBucketOptions } from '../types.js';

export class LeakyBucketStrategy {
  readonly name = 'leaky-bucket' as const;

  constructor(
    private readonly options: LeakyBucketOptions,
    private readonly store: RateLimitStore,
    private readonly keyPrefix: string,
  ) {}

  /** Compute current queue size after leaking since lastLeak */
  private leak(queue: number, lastLeak: number, now: number): number {
    const elapsed = (now - lastLeak) / 1000; // seconds
    const leaked = elapsed * this.options.leakRate;
    return Math.max(0, queue - leaked);
  }

  async check(key: string): Promise<RateLimitResult> {
    const storeKey = `${this.keyPrefix}:lb:${key}`;
    const now = Date.now();

    const entry = await this.store.get(storeKey);

    let queue: number;
    if (!entry) {
      queue = 0;
    } else {
      queue = this.leak(entry.queue ?? 0, entry.lastLeak ?? now, now);
    }

    const allowed = queue < this.options.capacity;
    const remaining = Math.max(0, this.options.capacity - Math.ceil(queue) - (allowed ? 1 : 0));

    // Time until a slot opens: (queue + 1 - capacity) / leakRate seconds
    const overflow = queue + 1 - this.options.capacity;
    const retryAfter = allowed ? 0 : Math.ceil((overflow / this.options.leakRate) * 1000);
    const resetAt = now + retryAfter;

    return {
      allowed,
      remaining,
      limit: this.options.capacity,
      resetAt,
      retryAfter,
    };
  }

  async consume(key: string): Promise<RateLimitResult> {
    const storeKey = `${this.keyPrefix}:lb:${key}`;
    const now = Date.now();

    const entry = await this.store.get(storeKey);

    let queue: number;
    let lastLeak: number;

    if (!entry) {
      queue = 0;
      lastLeak = now;
    } else {
      queue = this.leak(entry.queue ?? 0, entry.lastLeak ?? now, now);
      lastLeak = now;
    }

    const allowed = queue < this.options.capacity;

    if (allowed) {
      queue += 1;
    }

    const remaining = Math.max(0, this.options.capacity - Math.ceil(queue));
    // When blocked, queue == capacity. Time until one slot opens = 1/leakRate seconds.
    const retryAfter = allowed ? 0 : Math.ceil((1 / this.options.leakRate) * 1000);
    const resetAt = now + retryAfter;

    // TTL: time for bucket to drain completely
    const ttl = Math.ceil((this.options.capacity / this.options.leakRate) * 1000) + 5000;

    await this.store.set(
      storeKey,
      { count: Math.ceil(queue), resetAt, queue, lastLeak },
      ttl,
    );

    return {
      allowed,
      remaining,
      limit: this.options.capacity,
      resetAt,
      retryAfter,
    };
  }

  async reset(key: string): Promise<void> {
    const storeKey = `${this.keyPrefix}:lb:${key}`;
    await this.store.delete(storeKey);
  }

  async getStatus(key: string): Promise<{
    consumed: number;
    remaining: number;
    resetAt: number;
  }> {
    const storeKey = `${this.keyPrefix}:lb:${key}`;
    const now = Date.now();

    const entry = await this.store.get(storeKey);

    let queue: number;
    if (!entry) {
      queue = 0;
    } else {
      queue = this.leak(entry.queue ?? 0, entry.lastLeak ?? now, now);
    }

    const consumed = Math.ceil(queue);
    const remaining = Math.max(0, this.options.capacity - consumed);
    const drainTime = Math.ceil((queue / this.options.leakRate) * 1000);

    return {
      consumed,
      remaining,
      resetAt: now + drainTime,
    };
  }
}
