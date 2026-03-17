/**
 * @stardust/queue - Queue Rate Limiter
 *
 * Token-bucket algorithm with optional group-based rate limiting.
 * The bucket refills continuously at a rate of max/duration tokens per ms.
 */

import type { RateLimiterOptions } from './types.js';

// ---------------------------------------------------------------------------
// Bucket state
// ---------------------------------------------------------------------------

interface BucketState {
  tokens: number;
  lastRefill: number;
}

// ---------------------------------------------------------------------------
// QueueRateLimiter
// ---------------------------------------------------------------------------

export class QueueRateLimiter {
  private readonly max: number;
  private readonly duration: number;
  private readonly keyFn: (jobName: string) => string;
  private readonly buckets: Map<string, BucketState> = new Map();

  constructor(options: RateLimiterOptions) {
    if (options.max <= 0) throw new RangeError('max must be > 0');
    if (options.duration <= 0) throw new RangeError('duration must be > 0');

    this.max = options.max;
    this.duration = options.duration;
    this.keyFn = options.keyFn ?? (() => '__global__');
  }

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  /**
   * Attempt to consume one token for the given job name.
   * Returns true if the request is allowed, false if rate-limited.
   */
  tryConsume(jobName: string): boolean {
    const key = this.keyFn(jobName);
    const bucket = this._getBucket(key);
    this._refill(bucket);

    if (bucket.tokens >= 1) {
      bucket.tokens -= 1;
      return true;
    }

    return false;
  }

  /**
   * Return the number of milliseconds until the next token is available
   * for the given job name. Returns 0 if a token is already available.
   */
  msUntilNextToken(jobName: string): number {
    const key = this.keyFn(jobName);
    const bucket = this._getBucket(key);
    this._refill(bucket);

    if (bucket.tokens >= 1) return 0;

    // Rate of refill: max tokens per duration ms
    const msPerToken = this.duration / this.max;
    const deficit = 1 - bucket.tokens;
    return Math.ceil(deficit * msPerToken);
  }

  /**
   * Reset all token buckets.
   */
  reset(): void {
    this.buckets.clear();
  }

  /**
   * Reset the bucket for a specific job name / group key.
   */
  resetGroup(jobName: string): void {
    const key = this.keyFn(jobName);
    this.buckets.delete(key);
  }

  /**
   * Current token count for a group (after refill).
   */
  availableTokens(jobName: string): number {
    const key = this.keyFn(jobName);
    const bucket = this._getBucket(key);
    this._refill(bucket);
    return bucket.tokens;
  }

  /**
   * Snapshot of all active bucket keys.
   */
  groups(): string[] {
    return [...this.buckets.keys()];
  }

  // -------------------------------------------------------------------------
  // Internal helpers
  // -------------------------------------------------------------------------

  private _getBucket(key: string): BucketState {
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { tokens: this.max, lastRefill: Date.now() };
      this.buckets.set(key, bucket);
    }
    return bucket;
  }

  private _refill(bucket: BucketState): void {
    const now = Date.now();
    const elapsed = now - bucket.lastRefill;

    if (elapsed <= 0) return;

    // Tokens added = elapsed * (max / duration)
    const added = (elapsed / this.duration) * this.max;
    bucket.tokens = Math.min(this.max, bucket.tokens + added);
    bucket.lastRefill = now;
  }
}
