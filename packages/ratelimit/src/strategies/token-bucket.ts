/**
 * @stardust/ratelimit - Token Bucket Strategy
 *
 * Tokens accumulate at a fixed refill rate up to a maximum capacity.
 * Each request consumes one token. Allows short bursts up to capacity
 * while enforcing an average rate equal to refillRate.
 */

import type { RateLimitStore, RateLimitResult, TokenBucketOptions } from '../types.js';

export class TokenBucketStrategy {
  readonly name = 'token-bucket' as const;
  private readonly initialTokens: number;

  constructor(
    private readonly options: TokenBucketOptions,
    private readonly store: RateLimitStore,
    private readonly keyPrefix: string,
  ) {
    this.initialTokens = options.initialTokens ?? options.capacity;
  }

  private refill(tokens: number, lastRefill: number, now: number): number {
    const elapsed = (now - lastRefill) / 1000; // seconds
    const added = elapsed * this.options.refillRate;
    return Math.min(this.options.capacity, tokens + added);
  }

  async check(key: string): Promise<RateLimitResult> {
    const storeKey = `${this.keyPrefix}:tb:${key}`;
    const now = Date.now();

    const entry = await this.store.get(storeKey);

    let tokens: number;
    if (!entry) {
      tokens = this.initialTokens;
    } else {
      tokens = this.refill(entry.tokens ?? this.initialTokens, entry.lastRefill ?? now, now);
    }

    const allowed = tokens >= 1;
    const remaining = Math.max(0, Math.floor(tokens) - (allowed ? 1 : 0));

    // Time until next token is available
    const tokensNeeded = 1 - tokens;
    const retryAfter = allowed ? 0 : Math.ceil((tokensNeeded / this.options.refillRate) * 1000);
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
    const storeKey = `${this.keyPrefix}:tb:${key}`;
    const now = Date.now();

    const entry = await this.store.get(storeKey);

    let tokens: number;
    let lastRefill: number;

    if (!entry) {
      tokens = this.initialTokens;
      lastRefill = now;
    } else {
      tokens = this.refill(entry.tokens ?? this.initialTokens, entry.lastRefill ?? now, now);
      lastRefill = now;
    }

    const allowed = tokens >= 1;

    if (allowed) {
      tokens -= 1;
    }

    const remaining = Math.max(0, Math.floor(tokens));
    const tokensNeeded = 1 - tokens;
    const retryAfter = allowed ? 0 : Math.ceil((tokensNeeded / this.options.refillRate) * 1000);
    const resetAt = now + retryAfter;

    // TTL: time for bucket to refill from empty to full
    const ttl = Math.ceil((this.options.capacity / this.options.refillRate) * 1000) + 5000;

    await this.store.set(
      storeKey,
      { count: 0, resetAt, tokens, lastRefill },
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
    const storeKey = `${this.keyPrefix}:tb:${key}`;
    await this.store.delete(storeKey);
  }

  async getStatus(key: string): Promise<{
    consumed: number;
    remaining: number;
    resetAt: number;
  }> {
    const storeKey = `${this.keyPrefix}:tb:${key}`;
    const now = Date.now();

    const entry = await this.store.get(storeKey);

    let tokens: number;
    if (!entry) {
      tokens = this.initialTokens;
    } else {
      tokens = this.refill(entry.tokens ?? this.initialTokens, entry.lastRefill ?? now, now);
    }

    const remaining = Math.max(0, Math.floor(tokens));
    const consumed = this.options.capacity - remaining;
    const tokensNeeded = 1 - tokens;
    const retryAfter = tokens < 1 ? Math.ceil((tokensNeeded / this.options.refillRate) * 1000) : 0;

    return {
      consumed: Math.max(0, consumed),
      remaining,
      resetAt: now + retryAfter,
    };
  }
}
