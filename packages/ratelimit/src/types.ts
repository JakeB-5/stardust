/**
 * @stardust/ratelimit - Types and Interfaces
 */

// ---------------------------------------------------------------------------
// Strategy types
// ---------------------------------------------------------------------------

export type StrategyName = 'fixed-window' | 'sliding-window' | 'token-bucket' | 'leaky-bucket';

export interface RateLimitResult {
  /** Whether the request is allowed */
  allowed: boolean;
  /** Remaining requests in current window/bucket */
  remaining: number;
  /** Total limit (window size or bucket capacity) */
  limit: number;
  /** Unix timestamp (ms) when the limit resets */
  resetAt: number;
  /** How long to wait before retrying (ms), 0 if allowed */
  retryAfter: number;
}

export interface RateLimitStatus {
  key: string;
  strategy: StrategyName;
  remaining: number;
  limit: number;
  resetAt: number;
  consumed: number;
}

// ---------------------------------------------------------------------------
// Strategy options
// ---------------------------------------------------------------------------

export interface FixedWindowOptions {
  /** Max requests per window */
  limit: number;
  /** Window duration in ms */
  windowMs: number;
}

export interface SlidingWindowOptions {
  /** Max requests per window */
  limit: number;
  /** Window duration in ms */
  windowMs: number;
}

export interface TokenBucketOptions {
  /** Maximum bucket capacity */
  capacity: number;
  /** Tokens added per second */
  refillRate: number;
  /** Initial tokens (defaults to capacity) */
  initialTokens?: number;
}

export interface LeakyBucketOptions {
  /** Maximum queue capacity */
  capacity: number;
  /** Requests leaked (processed) per second */
  leakRate: number;
}

export type StrategyOptions =
  | ({ strategy: 'fixed-window' } & FixedWindowOptions)
  | ({ strategy: 'sliding-window' } & SlidingWindowOptions)
  | ({ strategy: 'token-bucket' } & TokenBucketOptions)
  | ({ strategy: 'leaky-bucket' } & LeakyBucketOptions);

// ---------------------------------------------------------------------------
// Store interface
// ---------------------------------------------------------------------------

export interface StoreEntry {
  count: number;
  resetAt: number;
  timestamps?: number[];
  tokens?: number;
  lastRefill?: number;
  queue?: number;
  lastLeak?: number;
}

export interface RateLimitStore {
  get(key: string): Promise<StoreEntry | undefined>;
  set(key: string, entry: StoreEntry, ttlMs?: number): Promise<void>;
  delete(key: string): Promise<void>;
  clear(): Promise<void>;
}

// ---------------------------------------------------------------------------
// Limiter config
// ---------------------------------------------------------------------------

export interface RateLimiterConfig {
  /** Store implementation (defaults to MemoryStore) */
  store?: RateLimitStore;
  /** Key prefix for namespacing */
  keyPrefix?: string;
}

// ---------------------------------------------------------------------------
// Middleware options
// ---------------------------------------------------------------------------

export type KeyExtractor = (req: IncomingRequest) => string;

export interface IncomingRequest {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
  ip?: string;
}

export interface OutgoingResponse {
  setHeader(name: string, value: string | number): void;
  writeHead(statusCode: number, headers?: Record<string, string | number>): void;
  end(body?: string): void;
  headersSent?: boolean;
}

export interface RateLimitMiddlewareOptions extends Omit<StrategyOptions, 'strategy'> {
  strategy?: StrategyName;
  /** Extract key from request (default: IP-based) */
  keyExtractor?: KeyExtractor;
  /** Custom message for 429 response */
  message?: string;
  /** Skip rate limiting for certain requests */
  skip?: (req: IncomingRequest) => boolean;
  /** Store to use */
  store?: RateLimitStore;
  /** Key prefix */
  keyPrefix?: string;
  /** Handler called when rate limit exceeded */
  onLimitReached?: (req: IncomingRequest, result: RateLimitResult) => void;
  /** Whether to set X-RateLimit-* headers (default: true) */
  headers?: boolean;
}
