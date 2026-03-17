/**
 * @stardust/ai - Retry Policy
 *
 * Retry wrapper with rate-limit awareness, exponential backoff,
 * and jitter for AI API calls.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Configuration for the retry policy. */
export interface AIRetryPolicyOptions {
  /** Maximum number of attempts (including the first). Default: 3. */
  maxAttempts?: number;
  /** Initial delay in ms before the first retry. Default: 1000. */
  initialDelayMs?: number;
  /** Maximum delay in ms (cap for exponential backoff). Default: 30000. */
  maxDelayMs?: number;
  /** Backoff multiplier. Default: 2. */
  backoffFactor?: number;
  /** Jitter factor in [0, 1]. 0 = no jitter, 1 = full jitter. Default: 0.2. */
  jitterFactor?: number;
  /** Additional HTTP status codes to retry on (besides 429 and 5xx). */
  retryOnStatus?: number[];
  /** Whether to retry on network errors. Default: true. */
  retryOnNetworkError?: boolean;
}

/** Context passed to the onRetry callback. */
export interface RetryContext {
  /** Attempt number (1-indexed). First attempt = 1. */
  attempt: number;
  /** The error that caused this retry. */
  error: unknown;
  /** Delay that will be waited before next attempt. */
  delayMs: number;
}

/** Full retry policy with resolved defaults. */
export interface AIRetryPolicy {
  maxAttempts: number;
  initialDelayMs: number;
  maxDelayMs: number;
  backoffFactor: number;
  jitterFactor: number;
  retryOnStatus: number[];
  retryOnNetworkError: boolean;
  /** Called before each retry. */
  onRetry?: (ctx: RetryContext) => void;
}

// ---------------------------------------------------------------------------
// Rate-limit error detection
// ---------------------------------------------------------------------------

/** Check if an error is a rate-limit (HTTP 429) error. */
export function isRateLimitError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;

  // Check status/statusCode property
  const statusCode =
    (error as { status?: number }).status ??
    (error as { statusCode?: number }).statusCode;
  if (statusCode === 429) return true;

  // Check error message for common rate-limit strings
  const message = (error as { message?: string }).message ?? '';
  return (
    message.toLowerCase().includes('rate limit') ||
    message.toLowerCase().includes('rate_limit') ||
    message.toLowerCase().includes('too many requests') ||
    message.includes('429')
  );
}

/**
 * Attempt to extract a retry-after value in ms from an error.
 * Checks the error object for `retryAfter`, `headers`, or falls back to 0.
 */
export function extractRetryAfterMs(error: unknown): number {
  if (!error || typeof error !== 'object') return 0;

  // Direct retryAfter property
  const direct = (error as { retryAfter?: number | string }).retryAfter;
  if (direct !== undefined) {
    const ms = typeof direct === 'number' ? direct * 1000 : parseInt(direct, 10) * 1000;
    return isNaN(ms) ? 0 : ms;
  }

  // Headers object (fetch Response style)
  const headers = (error as { headers?: { get?: (k: string) => string | null } }).headers;
  if (headers?.get) {
    const retryAfterHeader = headers.get('retry-after');
    if (retryAfterHeader) {
      const seconds = parseInt(retryAfterHeader, 10);
      if (!isNaN(seconds)) return seconds * 1000;
      // Could be an HTTP date
      const date = new Date(retryAfterHeader).getTime();
      if (!isNaN(date)) return Math.max(0, date - Date.now());
    }
  }

  return 0;
}

/** Check if an error is a transient server error (5xx). */
export function isTransientError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const statusCode =
    (error as { status?: number }).status ??
    (error as { statusCode?: number }).statusCode;
  return typeof statusCode === 'number' && statusCode >= 500 && statusCode < 600;
}

/** Check if an error looks like a network error. */
export function isNetworkError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const msg = error.message.toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('network error') ||
    msg.includes('econnreset') ||
    msg.includes('econnrefused') ||
    msg.includes('enotfound') ||
    msg.includes('etimedout') ||
    msg.includes('socket hang up') ||
    msg.includes('aborted') ||
    error.name === 'TypeError'
  );
}

// ---------------------------------------------------------------------------
// Delay helpers
// ---------------------------------------------------------------------------

function calculateDelay(
  attempt: number,
  policy: AIRetryPolicy,
  error: unknown,
): number {
  // If it's a rate-limit error with a retry-after header, respect it
  const retryAfter = extractRetryAfterMs(error);
  if (retryAfter > 0) {
    return Math.min(retryAfter + 100, policy.maxDelayMs); // +100ms buffer
  }

  // Exponential backoff
  const exponential = policy.initialDelayMs * Math.pow(policy.backoffFactor, attempt - 1);
  const capped = Math.min(exponential, policy.maxDelayMs);

  // Add jitter
  const jitter = capped * policy.jitterFactor * Math.random();
  return Math.floor(capped + jitter);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ---------------------------------------------------------------------------
// withRetry
// ---------------------------------------------------------------------------

/**
 * Execute a function with automatic retries according to the provided policy.
 *
 * @param fn     - Async function to execute.
 * @param policy - Retry policy configuration.
 * @returns The result of the first successful execution.
 * @throws The last error if all attempts are exhausted.
 *
 * @example
 * ```ts
 * const result = await withRetry(
 *   () => client.chat(messages),
 *   { maxAttempts: 3, initialDelayMs: 1000 },
 * );
 * ```
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  policy: Partial<AIRetryPolicy> | AIRetryPolicyOptions = {},
): Promise<T> {
  const resolved = resolvePolicy(policy);
  let lastError: unknown;

  for (let attempt = 1; attempt <= resolved.maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;

      // On the last attempt, don't retry
      if (attempt === resolved.maxAttempts) break;

      // Determine if this error is retryable
      const isRetryable =
        isRateLimitError(error) ||
        isTransientError(error) ||
        (resolved.retryOnNetworkError && isNetworkError(error)) ||
        (resolved.retryOnStatus.length > 0 && isStatusError(error, resolved.retryOnStatus));

      if (!isRetryable) {
        throw error;
      }

      const delayMs = calculateDelay(attempt, resolved, error);

      if (resolved.onRetry) {
        resolved.onRetry({ attempt, error, delayMs });
      }

      await sleep(delayMs);
    }
  }

  throw lastError;
}

function isStatusError(error: unknown, statuses: number[]): boolean {
  if (!error || typeof error !== 'object') return false;
  const statusCode =
    (error as { status?: number }).status ??
    (error as { statusCode?: number }).statusCode;
  return typeof statusCode === 'number' && statuses.includes(statusCode);
}

function resolvePolicy(
  partial: Partial<AIRetryPolicy> | AIRetryPolicyOptions,
): AIRetryPolicy {
  return {
    maxAttempts: partial.maxAttempts ?? 3,
    initialDelayMs: partial.initialDelayMs ?? 1000,
    maxDelayMs: partial.maxDelayMs ?? 30_000,
    backoffFactor: partial.backoffFactor ?? 2,
    jitterFactor: partial.jitterFactor ?? 0.2,
    retryOnStatus: (partial as AIRetryPolicy).retryOnStatus ?? [],
    retryOnNetworkError: partial.retryOnNetworkError ?? true,
    onRetry: (partial as AIRetryPolicy).onRetry,
  };
}

// ---------------------------------------------------------------------------
// createRetryPolicy
// ---------------------------------------------------------------------------

/**
 * Create a resolved AIRetryPolicy from partial options.
 */
export function createRetryPolicy(options: AIRetryPolicyOptions = {}): AIRetryPolicy {
  return resolvePolicy(options);
}

/** A conservative retry policy suitable for most AI API calls. */
export const DEFAULT_RETRY_POLICY: AIRetryPolicy = createRetryPolicy({
  maxAttempts: 3,
  initialDelayMs: 1000,
  maxDelayMs: 30_000,
  backoffFactor: 2,
  jitterFactor: 0.2,
  retryOnNetworkError: true,
});

/** An aggressive retry policy for high-availability scenarios. */
export const AGGRESSIVE_RETRY_POLICY: AIRetryPolicy = createRetryPolicy({
  maxAttempts: 5,
  initialDelayMs: 500,
  maxDelayMs: 60_000,
  backoffFactor: 2,
  jitterFactor: 0.3,
  retryOnNetworkError: true,
});

/** A no-retry policy (single attempt). */
export const NO_RETRY_POLICY: AIRetryPolicy = createRetryPolicy({
  maxAttempts: 1,
  retryOnNetworkError: false,
});
