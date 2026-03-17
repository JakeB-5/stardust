/**
 * @stardust/testing - Test Lifecycle Management
 *
 * TestSuite provides a structured way to manage before/after hooks,
 * timeout configuration, retry logic, and skip/only helpers.
 */

import type { LifecycleHookFn } from './types.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface TestSuiteOptions {
  /** Default timeout in milliseconds for each hook/test. */
  timeout?: number;
  /** Number of retries for failed tests. */
  retries?: number;
  /** Skip all tests in this suite. */
  skip?: boolean;
  /** Run only tests in this suite (useful for focusing). */
  only?: boolean;
}

export interface RunResult {
  name: string;
  passed: boolean;
  error: Error | null;
  durationMs: number;
  retries: number;
}

export interface SuiteResult {
  passed: number;
  failed: number;
  skipped: number;
  total: number;
  durationMs: number;
  results: RunResult[];
}

// ---------------------------------------------------------------------------
// TestSuite
// ---------------------------------------------------------------------------

/**
 * A composable test lifecycle manager.
 *
 * Provides hook registration (beforeAll / afterAll / beforeEach / afterEach),
 * timeout management, and retry logic for use inside Vitest describe blocks.
 *
 * @example
 * const suite = new TestSuite({ timeout: 5000 });
 * suite.beforeAll(async () => { await db.setup(); });
 * suite.afterAll(async () => { await db.teardown(); });
 * suite.beforeEach(async () => { await db.truncate('users'); });
 *
 * // Inside vitest:
 * beforeAll(() => suite.runBeforeAll());
 * afterAll(() => suite.runAfterAll());
 * beforeEach(() => suite.runBeforeEach());
 * afterEach(() => suite.runAfterEach());
 */
export class TestSuite {
  private beforeAllHooks: LifecycleHookFn[] = [];
  private afterAllHooks: LifecycleHookFn[] = [];
  private beforeEachHooks: LifecycleHookFn[] = [];
  private afterEachHooks: LifecycleHookFn[] = [];
  private readonly options: Required<TestSuiteOptions>;

  constructor(options: TestSuiteOptions = {}) {
    this.options = {
      timeout: options.timeout ?? 5000,
      retries: options.retries ?? 0,
      skip: options.skip ?? false,
      only: options.only ?? false,
    };
  }

  // -------------------------------------------------------------------------
  // Hook registration
  // -------------------------------------------------------------------------

  /**
   * Register a hook to run once before all tests in the suite.
   */
  beforeAll(fn: LifecycleHookFn): this {
    this.beforeAllHooks.push(fn);
    return this;
  }

  /**
   * Register a hook to run once after all tests in the suite.
   */
  afterAll(fn: LifecycleHookFn): this {
    this.afterAllHooks.push(fn);
    return this;
  }

  /**
   * Register a hook to run before each test.
   */
  beforeEach(fn: LifecycleHookFn): this {
    this.beforeEachHooks.push(fn);
    return this;
  }

  /**
   * Register a hook to run after each test.
   */
  afterEach(fn: LifecycleHookFn): this {
    this.afterEachHooks.push(fn);
    return this;
  }

  /**
   * Alias for beforeAll.
   */
  setup(fn: LifecycleHookFn): this {
    return this.beforeAll(fn);
  }

  /**
   * Alias for afterAll.
   */
  teardown(fn: LifecycleHookFn): this {
    return this.afterAll(fn);
  }

  // -------------------------------------------------------------------------
  // Hook runners
  // -------------------------------------------------------------------------

  /**
   * Execute all beforeAll hooks in registration order.
   */
  async runBeforeAll(): Promise<void> {
    for (const hook of this.beforeAllHooks) {
      await this.runWithTimeout(hook, this.options.timeout);
    }
  }

  /**
   * Execute all afterAll hooks in registration order.
   */
  async runAfterAll(): Promise<void> {
    const errors: Error[] = [];
    for (const hook of this.afterAllHooks) {
      try {
        await this.runWithTimeout(hook, this.options.timeout);
      } catch (err) {
        errors.push(err instanceof Error ? err : new Error(String(err)));
      }
    }
    if (errors.length > 0) {
      throw new AggregateError(errors, `afterAll hooks failed: ${errors.map((e) => e.message).join('; ')}`);
    }
  }

  /**
   * Execute all beforeEach hooks in registration order.
   */
  async runBeforeEach(): Promise<void> {
    for (const hook of this.beforeEachHooks) {
      await this.runWithTimeout(hook, this.options.timeout);
    }
  }

  /**
   * Execute all afterEach hooks in registration order.
   */
  async runAfterEach(): Promise<void> {
    const errors: Error[] = [];
    for (const hook of this.afterEachHooks) {
      try {
        await this.runWithTimeout(hook, this.options.timeout);
      } catch (err) {
        errors.push(err instanceof Error ? err : new Error(String(err)));
      }
    }
    if (errors.length > 0) {
      throw new AggregateError(errors, `afterEach hooks failed: ${errors.map((e) => e.message).join('; ')}`);
    }
  }

  // -------------------------------------------------------------------------
  // Run tests
  // -------------------------------------------------------------------------

  /**
   * Run an array of named test functions, applying beforeEach/afterEach hooks,
   * timeout, and retry logic.
   *
   * Returns a summary of results.
   */
  async run(tests: Array<{ name: string; fn: () => Promise<void> | void }>): Promise<SuiteResult> {
    if (this.options.skip) {
      return {
        passed: 0,
        failed: 0,
        skipped: tests.length,
        total: tests.length,
        durationMs: 0,
        results: tests.map((t) => ({
          name: t.name,
          passed: true,
          error: null,
          durationMs: 0,
          retries: 0,
        })),
      };
    }

    await this.runBeforeAll();

    const results: RunResult[] = [];
    const suiteStart = Date.now();

    for (const test of tests) {
      const result = await this.runTest(test.name, test.fn);
      results.push(result);
    }

    await this.runAfterAll();

    const durationMs = Date.now() - suiteStart;
    const passed = results.filter((r) => r.passed).length;
    const failed = results.filter((r) => !r.passed).length;

    return {
      passed,
      failed,
      skipped: 0,
      total: tests.length,
      durationMs,
      results,
    };
  }

  /**
   * Run a single named test with hooks, timeout, and retry.
   */
  async runTest(name: string, fn: () => Promise<void> | void): Promise<RunResult> {
    const maxRetries = this.options.retries;
    let lastError: Error | null = null;
    let attemptCount = 0;
    const start = Date.now();

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      attemptCount = attempt;

      try {
        await this.runBeforeEach();
        await this.runWithTimeout(fn, this.options.timeout);
        await this.runAfterEach();

        return {
          name,
          passed: true,
          error: null,
          durationMs: Date.now() - start,
          retries: attempt,
        };
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));

        try {
          await this.runAfterEach();
        } catch {
          // Best-effort cleanup
        }

        if (attempt < maxRetries) {
          // Will retry
          continue;
        }
      }
    }

    return {
      name,
      passed: false,
      error: lastError,
      durationMs: Date.now() - start,
      retries: attemptCount,
    };
  }

  // -------------------------------------------------------------------------
  // Configuration
  // -------------------------------------------------------------------------

  /**
   * Update the timeout for this suite.
   */
  setTimeout(ms: number): this {
    (this.options as Record<string, unknown>)['timeout'] = ms;
    return this;
  }

  /**
   * Update the retry count for this suite.
   */
  setRetries(n: number): this {
    (this.options as Record<string, unknown>)['retries'] = n;
    return this;
  }

  /**
   * Mark this suite as skipped.
   */
  skip(): this {
    (this.options as Record<string, unknown>)['skip'] = true;
    return this;
  }

  /**
   * Mark this suite as focused (only).
   */
  only(): this {
    (this.options as Record<string, unknown>)['only'] = true;
    return this;
  }

  /**
   * Clear all registered hooks.
   */
  reset(): this {
    this.beforeAllHooks = [];
    this.afterAllHooks = [];
    this.beforeEachHooks = [];
    this.afterEachHooks = [];
    return this;
  }

  /**
   * Get the current options.
   */
  get config(): Required<TestSuiteOptions> {
    return { ...this.options };
  }

  // -------------------------------------------------------------------------
  // Timeout helper
  // -------------------------------------------------------------------------

  private runWithTimeout(fn: LifecycleHookFn, timeoutMs: number): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`Hook/test timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      const cleanup = () => clearTimeout(timer);

      try {
        const result = fn();
        if (result instanceof Promise) {
          result.then(() => { cleanup(); resolve(); }, (err: unknown) => { cleanup(); reject(err); });
        } else {
          cleanup();
          resolve();
        }
      } catch (err) {
        cleanup();
        reject(err);
      }
    });
  }
}

// ---------------------------------------------------------------------------
// Skip / Only helpers
// ---------------------------------------------------------------------------

/**
 * Conditionally skip a test based on a boolean condition.
 * Returns 'skip' | 'run' to be used with Vitest's test.skipIf.
 */
export function skipIf(condition: boolean): 'skip' | 'run' {
  return condition ? 'skip' : 'run';
}

/**
 * Conditionally focus a test based on a boolean condition.
 */
export function onlyIf(condition: boolean): 'only' | 'run' {
  return condition ? 'only' : 'run';
}

/**
 * Create a retry wrapper that runs a test function up to `n` times.
 */
export function withRetry(
  n: number,
  fn: () => Promise<void> | void,
): () => Promise<void> {
  return async () => {
    let lastError: unknown;
    for (let i = 0; i <= n; i++) {
      try {
        await fn();
        return;
      } catch (err) {
        lastError = err;
      }
    }
    throw lastError;
  };
}

/**
 * Wrap a test function with a timeout.
 */
export function withTimeout(
  ms: number,
  fn: () => Promise<void> | void,
): () => Promise<void> {
  return () =>
    new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`Test timed out after ${ms}ms`));
      }, ms);

      const cleanup = () => clearTimeout(timer);

      try {
        const result = fn();
        if (result instanceof Promise) {
          result.then(() => { cleanup(); resolve(); }, (err: unknown) => { cleanup(); reject(err); });
        } else {
          cleanup();
          resolve();
        }
      } catch (err) {
        cleanup();
        reject(err);
      }
    });
}
