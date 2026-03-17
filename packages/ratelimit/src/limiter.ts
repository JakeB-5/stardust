/**
 * @stardust/ratelimit - RateLimiter
 *
 * Main rate limiter class that wraps a strategy and store,
 * providing a unified API for checking and consuming rate limits.
 */

import { FixedWindowStrategy } from './strategies/fixed-window.js';
import { SlidingWindowStrategy } from './strategies/sliding-window.js';
import { TokenBucketStrategy } from './strategies/token-bucket.js';
import { LeakyBucketStrategy } from './strategies/leaky-bucket.js';
import { MemoryStore } from './stores/memory.js';
import type {
  RateLimitResult,
  RateLimitStatus,
  RateLimiterConfig,
  StrategyOptions,
  RateLimitStore,
} from './types.js';

type AnyStrategy =
  | FixedWindowStrategy
  | SlidingWindowStrategy
  | TokenBucketStrategy
  | LeakyBucketStrategy;

export class RateLimiter {
  private readonly strategy: AnyStrategy;
  private readonly store: RateLimitStore;
  private readonly keyPrefix: string;

  constructor(strategyOptions: StrategyOptions, config: RateLimiterConfig = {}) {
    this.keyPrefix = config.keyPrefix ?? 'rl';
    this.store = config.store ?? new MemoryStore();

    this.strategy = this.createStrategy(strategyOptions);
  }

  private createStrategy(options: StrategyOptions): AnyStrategy {
    switch (options.strategy) {
      case 'fixed-window':
        return new FixedWindowStrategy(
          { limit: options.limit, windowMs: options.windowMs },
          this.store,
          this.keyPrefix,
        );

      case 'sliding-window':
        return new SlidingWindowStrategy(
          { limit: options.limit, windowMs: options.windowMs },
          this.store,
          this.keyPrefix,
        );

      case 'token-bucket':
        return new TokenBucketStrategy(
          {
            capacity: options.capacity,
            refillRate: options.refillRate,
            initialTokens: options.initialTokens,
          },
          this.store,
          this.keyPrefix,
        );

      case 'leaky-bucket':
        return new LeakyBucketStrategy(
          { capacity: options.capacity, leakRate: options.leakRate },
          this.store,
          this.keyPrefix,
        );

      default: {
        const exhaustive: never = options;
        throw new Error(`Unknown strategy: ${JSON.stringify(exhaustive)}`);
      }
    }
  }

  /**
   * Check if a key would be allowed without consuming a token.
   * Does not mutate state.
   */
  async check(key: string): Promise<RateLimitResult> {
    return this.strategy.check(key);
  }

  /**
   * Consume one unit for the given key.
   * Returns result indicating whether the request was allowed.
   */
  async consume(key: string): Promise<RateLimitResult> {
    return this.strategy.consume(key);
  }

  /**
   * Reset the rate limit state for the given key.
   */
  async reset(key: string): Promise<void> {
    return this.strategy.reset(key);
  }

  /**
   * Get current status for the given key.
   */
  async getStatus(key: string): Promise<RateLimitStatus> {
    const status = await this.strategy.getStatus(key);
    return {
      key,
      strategy: this.strategy.name,
      ...status,
      limit: this.getLimit(),
    };
  }

  /** Get the configured limit (capacity) */
  private getLimit(): number {
    if (
      this.strategy instanceof FixedWindowStrategy ||
      this.strategy instanceof SlidingWindowStrategy
    ) {
      return (this.strategy as unknown as { options: { limit: number } }).options?.limit ?? 0;
    }
    if (this.strategy instanceof TokenBucketStrategy) {
      return (this.strategy as unknown as { options: { capacity: number } }).options?.capacity ?? 0;
    }
    if (this.strategy instanceof LeakyBucketStrategy) {
      return (this.strategy as unknown as { options: { capacity: number } }).options?.capacity ?? 0;
    }
    return 0;
  }

  /** Access the underlying store */
  getStore(): RateLimitStore {
    return this.store;
  }

  /** Name of the active strategy */
  get strategyName(): string {
    return this.strategy.name;
  }
}
