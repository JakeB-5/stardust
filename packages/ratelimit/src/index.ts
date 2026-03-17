/**
 * @stardust/ratelimit
 *
 * Rate limiting middleware with multiple strategies:
 * - Fixed Window
 * - Sliding Window Log
 * - Token Bucket
 * - Leaky Bucket
 */

// Core
export { RateLimiter } from './limiter.js';

// Strategies
export { FixedWindowStrategy } from './strategies/fixed-window.js';
export { SlidingWindowStrategy } from './strategies/sliding-window.js';
export { TokenBucketStrategy } from './strategies/token-bucket.js';
export { LeakyBucketStrategy } from './strategies/leaky-bucket.js';

// Stores
export { MemoryStore } from './stores/memory.js';

// Middleware
export { rateLimit, createRateLimiter } from './middleware.js';
export type { RateLimitMiddleware, NextFunction } from './middleware.js';

// Types
export type {
  StrategyName,
  RateLimitResult,
  RateLimitStatus,
  FixedWindowOptions,
  SlidingWindowOptions,
  TokenBucketOptions,
  LeakyBucketOptions,
  StrategyOptions,
  StoreEntry,
  RateLimitStore,
  RateLimiterConfig,
  KeyExtractor,
  IncomingRequest,
  OutgoingResponse,
  RateLimitMiddlewareOptions,
} from './types.js';
