/**
 * @stardust/queue - Backoff Strategies
 *
 * Provides configurable retry delay strategies for failed jobs.
 */

import type { BackoffOptions } from './types.js';

// ---------------------------------------------------------------------------
// Interface
// ---------------------------------------------------------------------------

export interface BackoffStrategy {
  /** Return delay in milliseconds for the given attempt number (1-based) */
  delay(attempt: number): number;
  /** Human-readable description of the strategy */
  describe(): string;
}

// ---------------------------------------------------------------------------
// Fixed Backoff
// ---------------------------------------------------------------------------

export interface FixedBackoffOptions {
  /** Fixed delay in milliseconds between retries. Default: 1000 */
  delay?: number;
}

/**
 * Returns a constant delay between every retry.
 *
 * @example
 * const backoff = new FixedBackoff({ delay: 2000 });
 * backoff.delay(1); // 2000
 * backoff.delay(5); // 2000
 */
export class FixedBackoff implements BackoffStrategy {
  private readonly _delay: number;

  constructor(options: FixedBackoffOptions = {}) {
    this._delay = options.delay ?? 1000;
  }

  delay(_attempt: number): number {
    return this._delay;
  }

  describe(): string {
    return `FixedBackoff(delay=${this._delay}ms)`;
  }
}

// ---------------------------------------------------------------------------
// Exponential Backoff
// ---------------------------------------------------------------------------

export interface ExponentialBackoffOptions {
  /** Initial delay in milliseconds. Default: 500 */
  initialDelay?: number;
  /** Maximum delay cap in milliseconds. Default: 30000 */
  maxDelay?: number;
  /** Multiplication factor per attempt. Default: 2 */
  factor?: number;
  /** Whether to apply random jitter (±25%). Default: true */
  jitter?: boolean;
}

/**
 * Doubles the delay with each attempt, optionally adding jitter.
 *
 * Formula: min(initialDelay * factor^(attempt-1), maxDelay) ± jitter
 *
 * @example
 * const backoff = new ExponentialBackoff({ initialDelay: 100, factor: 2 });
 * backoff.delay(1); // ~100ms
 * backoff.delay(2); // ~200ms
 * backoff.delay(3); // ~400ms
 */
export class ExponentialBackoff implements BackoffStrategy {
  private readonly initialDelay: number;
  private readonly maxDelay: number;
  private readonly factor: number;
  private readonly jitter: boolean;

  constructor(options: ExponentialBackoffOptions = {}) {
    this.initialDelay = options.initialDelay ?? 500;
    this.maxDelay = options.maxDelay ?? 30_000;
    this.factor = options.factor ?? 2;
    this.jitter = options.jitter ?? true;
  }

  delay(attempt: number): number {
    const base = Math.min(
      this.initialDelay * Math.pow(this.factor, attempt - 1),
      this.maxDelay,
    );

    if (!this.jitter) {
      return Math.round(base);
    }

    // ±25% jitter
    const jitterRange = base * 0.25;
    const jitterValue = (Math.random() * 2 - 1) * jitterRange;
    return Math.max(0, Math.round(base + jitterValue));
  }

  describe(): string {
    return `ExponentialBackoff(initial=${this.initialDelay}ms, factor=${this.factor}, max=${this.maxDelay}ms, jitter=${this.jitter})`;
  }
}

// ---------------------------------------------------------------------------
// Linear Backoff
// ---------------------------------------------------------------------------

export interface LinearBackoffOptions {
  /** Initial delay in milliseconds. Default: 1000 */
  initialDelay?: number;
  /** How much to add per attempt. Default: 1000 */
  increment?: number;
  /** Maximum delay cap in milliseconds. Default: 30000 */
  maxDelay?: number;
  /** Whether to apply random jitter (±10%). Default: false */
  jitter?: boolean;
}

/**
 * Increases the delay linearly with each attempt.
 *
 * Formula: min(initialDelay + increment * (attempt-1), maxDelay)
 *
 * @example
 * const backoff = new LinearBackoff({ initialDelay: 1000, increment: 500 });
 * backoff.delay(1); // 1000ms
 * backoff.delay(2); // 1500ms
 * backoff.delay(3); // 2000ms
 */
export class LinearBackoff implements BackoffStrategy {
  private readonly initialDelay: number;
  private readonly increment: number;
  private readonly maxDelay: number;
  private readonly jitter: boolean;

  constructor(options: LinearBackoffOptions = {}) {
    this.initialDelay = options.initialDelay ?? 1000;
    this.increment = options.increment ?? 1000;
    this.maxDelay = options.maxDelay ?? 30_000;
    this.jitter = options.jitter ?? false;
  }

  delay(attempt: number): number {
    const base = Math.min(
      this.initialDelay + this.increment * (attempt - 1),
      this.maxDelay,
    );

    if (!this.jitter) {
      return Math.round(base);
    }

    // ±10% jitter
    const jitterRange = base * 0.10;
    const jitterValue = (Math.random() * 2 - 1) * jitterRange;
    return Math.max(0, Math.round(base + jitterValue));
  }

  describe(): string {
    return `LinearBackoff(initial=${this.initialDelay}ms, increment=${this.increment}ms, max=${this.maxDelay}ms)`;
  }
}

// ---------------------------------------------------------------------------
// Custom Backoff
// ---------------------------------------------------------------------------

export interface CustomBackoffOptions {
  /** User-provided function: attempt (1-based) → delay in ms */
  fn: (attempt: number) => number;
  /** Optional label for describe() */
  label?: string;
}

/**
 * Delegates delay calculation to a user-supplied function.
 *
 * @example
 * const backoff = new CustomBackoff({ fn: (n) => n * n * 100 });
 * backoff.delay(3); // 900ms
 */
export class CustomBackoff implements BackoffStrategy {
  private readonly fn: (attempt: number) => number;
  private readonly label: string;

  constructor(options: CustomBackoffOptions) {
    this.fn = options.fn;
    this.label = options.label ?? 'custom';
  }

  delay(attempt: number): number {
    return Math.max(0, Math.round(this.fn(attempt)));
  }

  describe(): string {
    return `CustomBackoff(label=${this.label})`;
  }
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

/**
 * Create a BackoffStrategy from a BackoffOptions descriptor.
 */
export function createBackoff(options: BackoffOptions): BackoffStrategy {
  switch (options.type) {
    case 'fixed':
      return new FixedBackoff({ delay: options.delay ?? options.initialDelay });

    case 'exponential':
      return new ExponentialBackoff({
        initialDelay: options.initialDelay,
        maxDelay: options.maxDelay,
        factor: options.factor,
        jitter: options.jitter,
      });

    case 'linear':
      return new LinearBackoff({
        initialDelay: options.initialDelay,
        maxDelay: options.maxDelay,
        jitter: options.jitter,
      });

    case 'custom':
      if (!options.customFn) {
        throw new Error('CustomBackoff requires a customFn');
      }
      return new CustomBackoff({ fn: options.customFn });

    default: {
      const _exhaustive: never = options.type;
      throw new Error(`Unknown backoff type: ${_exhaustive}`);
    }
  }
}
