/**
 * @stardust/testing - Shared Types
 *
 * Type definitions used across the testing utilities.
 */

// ---------------------------------------------------------------------------
// Mock types
// ---------------------------------------------------------------------------

export interface MockCall<TArgs extends unknown[] = unknown[]> {
  args: TArgs;
  returnValue: unknown;
  thrownError: unknown | null;
  timestamp: number;
}

export interface MockFunction<TArgs extends unknown[] = unknown[], TReturn = unknown> {
  (...args: TArgs): TReturn;
  calls: MockCall<TArgs>[];
  callCount: number;
  lastCall: TArgs | undefined;
  mockReturnValue(value: TReturn): this;
  mockResolvedValue(value: Awaited<TReturn>): this;
  mockRejectedValue(error: unknown): this;
  mockImplementation(fn: (...args: TArgs) => TReturn): this;
  mockImplementationOnce(fn: (...args: TArgs) => TReturn): this;
  calledWith(...args: TArgs): boolean;
  reset(): this;
  restore(): void;
}

export type Awaited<T> = T extends Promise<infer U> ? U : T;

// ---------------------------------------------------------------------------
// Fixture types
// ---------------------------------------------------------------------------

export type FixtureFactory<T> = (sequence: number, overrides: Partial<T>) => T;

export interface FixtureDefinition<T> {
  name: string;
  factory: FixtureFactory<T>;
}

// ---------------------------------------------------------------------------
// Assertion types
// ---------------------------------------------------------------------------

export interface AssertionOptions {
  message?: string;
}

export interface EventuallyOptions {
  timeout?: number;
  interval?: number;
  message?: string;
}

export interface SnapshotOptions {
  update?: boolean;
  snapshotDir?: string;
}

// ---------------------------------------------------------------------------
// Benchmark types
// ---------------------------------------------------------------------------

export interface BenchmarkOptions {
  warmupRounds?: number;
  measureRounds?: number;
  timeout?: number;
}

export interface BenchmarkResult {
  name: string;
  opsPerSecond: number;
  meanMs: number;
  medianMs: number;
  stddevMs: number;
  p95Ms: number;
  minMs: number;
  maxMs: number;
  samples: number;
  memoryDeltaBytes?: number;
}

// ---------------------------------------------------------------------------
// HTTP test types
// ---------------------------------------------------------------------------

export interface TestRequestOptions {
  timeout?: number;
}

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';

// ---------------------------------------------------------------------------
// Database test types
// ---------------------------------------------------------------------------

export interface TestDatabaseOptions {
  /** Use persistent connection string, or default to in-memory */
  connectionString?: string;
  /** Tables to auto-truncate between tests */
  autoTruncate?: string[];
}

// ---------------------------------------------------------------------------
// Timer types
// ---------------------------------------------------------------------------

export interface FakeTimer {
  advance(ms: number): Promise<void>;
  advanceToNext(): Promise<void>;
  runAll(): Promise<void>;
  restore(): void;
  now(): number;
}

// ---------------------------------------------------------------------------
// Test lifecycle types
// ---------------------------------------------------------------------------

export type LifecycleHookFn = () => Promise<void> | void;
