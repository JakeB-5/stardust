/**
 * @stardust/testing - Custom Assertions
 *
 * Extended assertion helpers beyond what Vitest/Node provides:
 * deep partial matching, schema validation, error code assertions,
 * eventually/retry, snapshot matching, and more.
 */

import { StardustError } from '@stardust/core';
import type { EventuallyOptions } from './types.js';

// ---------------------------------------------------------------------------
// Assertion error
// ---------------------------------------------------------------------------

export class AssertionError extends Error {
  readonly actual: unknown;
  readonly expected: unknown;

  constructor(message: string, actual?: unknown, expected?: unknown) {
    super(message);
    this.name = 'AssertionError';
    this.actual = actual;
    this.expected = expected;

    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, AssertionError);
    }
  }
}

function fail(message: string, actual?: unknown, expected?: unknown): never {
  throw new AssertionError(message, actual, expected);
}

// ---------------------------------------------------------------------------
// Deep partial match helpers
// ---------------------------------------------------------------------------

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

/**
 * Check whether `actual` deeply contains all properties in `expected`.
 * Extra keys in `actual` are ignored; nested objects are also checked partially.
 */
function deepContainsCheck(actual: unknown, expected: unknown, path: string): string | null {
  if (expected === null || expected === undefined) {
    if (actual !== expected) {
      return `${path}: expected ${String(expected)}, got ${String(actual)}`;
    }
    return null;
  }

  if (isPlainObject(expected)) {
    if (!isPlainObject(actual)) {
      return `${path}: expected object, got ${typeof actual}`;
    }
    for (const key of Object.keys(expected)) {
      const err = deepContainsCheck(
        (actual as Record<string, unknown>)[key],
        (expected as Record<string, unknown>)[key],
        path ? `${path}.${key}` : key,
      );
      if (err) return err;
    }
    return null;
  }

  if (Array.isArray(expected)) {
    if (!Array.isArray(actual)) {
      return `${path}: expected array, got ${typeof actual}`;
    }
    if (actual.length < expected.length) {
      return `${path}: expected array length >= ${expected.length}, got ${actual.length}`;
    }
    for (let i = 0; i < expected.length; i++) {
      const err = deepContainsCheck(actual[i], expected[i], `${path}[${i}]`);
      if (err) return err;
    }
    return null;
  }

  if (actual !== expected) {
    return `${path}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Schema-like validation (duck-typed for @stardust/validation shape)
// ---------------------------------------------------------------------------

interface ValidationSchema {
  validate(data: unknown): { valid: boolean; errors?: Array<{ message: string }> };
}

function isValidationSchema(obj: unknown): obj is ValidationSchema {
  return (
    typeof obj === 'object' &&
    obj !== null &&
    typeof (obj as Record<string, unknown>)['validate'] === 'function'
  );
}

// ---------------------------------------------------------------------------
// Snapshot store (in-process, for inline snapshots)
// ---------------------------------------------------------------------------

const snapshots = new Map<string, string>();
let updateSnapshots = false;

export function setUpdateSnapshots(val: boolean): void {
  updateSnapshots = val;
}

// ---------------------------------------------------------------------------
// Serializer for snapshots
// ---------------------------------------------------------------------------

function serialize(value: unknown, indent = 0): string {
  const pad = ' '.repeat(indent);
  const inner = ' '.repeat(indent + 2);

  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value instanceof Date) return `Date(${value.toISOString()})`;
  if (value instanceof RegExp) return value.toString();
  if (value instanceof Error) return `Error(${value.message})`;

  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    const items = value.map((v) => `${inner}${serialize(v, indent + 2)}`).join(',\n');
    return `[\n${items}\n${pad}]`;
  }

  if (isPlainObject(value)) {
    const keys = Object.keys(value as Record<string, unknown>).sort();
    if (keys.length === 0) return '{}';
    const entries = keys
      .map((k) => `${inner}${JSON.stringify(k)}: ${serialize((value as Record<string, unknown>)[k], indent + 2)}`)
      .join(',\n');
    return `{\n${entries}\n${pad}}`;
  }

  return JSON.stringify(value);
}

// ---------------------------------------------------------------------------
// assert namespace
// ---------------------------------------------------------------------------

export const assert = {
  /**
   * Assert that `actual` deeply contains all properties in `expected`.
   * Extra properties in `actual` are ignored.
   */
  deepContains(actual: unknown, expected: unknown, message?: string): void {
    const err = deepContainsCheck(actual, expected, '');
    if (err) {
      fail(message ?? `deepContains failed: ${err}`, actual, expected);
    }
  },

  /**
   * Assert that `data` validates against a schema object.
   * Supports objects with a `.validate(data)` method.
   */
  matchesSchema(data: unknown, schema: unknown, message?: string): void {
    if (!isValidationSchema(schema)) {
      fail(
        message ?? 'matchesSchema: provided schema does not have a .validate() method',
        data,
        schema,
      );
    }

    const result = schema.validate(data);
    if (!result.valid) {
      const errors = result.errors?.map((e) => e.message).join(', ') ?? 'validation failed';
      fail(message ?? `matchesSchema failed: ${errors}`, data, schema);
    }
  },

  /**
   * Assert that a function throws a StardustError with the specified code.
   */
  async throwsWithCode(
    fn: () => unknown,
    code: string,
    message?: string,
  ): Promise<StardustError> {
    let threw = false;
    let caughtError: unknown;

    try {
      const result = fn();
      if (result instanceof Promise) {
        await result;
      }
    } catch (err) {
      threw = true;
      caughtError = err;
    }

    if (!threw) {
      fail(message ?? `Expected function to throw StardustError with code '${code}', but it did not throw`);
    }

    if (!StardustError.isStardustError(caughtError)) {
      fail(
        message ?? `Expected StardustError with code '${code}', got: ${String(caughtError)}`,
        caughtError,
        { code },
      );
    }

    if (caughtError.code !== code) {
      fail(
        message ?? `Expected StardustError code '${code}', got '${caughtError.code}'`,
        caughtError.code,
        code,
      );
    }

    return caughtError;
  },

  /**
   * Retry `fn` until it passes (no thrown error) within `timeout` ms.
   * Useful for async state that settles after a delay.
   */
  async eventually(
    fn: () => unknown,
    options: EventuallyOptions = {},
  ): Promise<void> {
    const timeout = options.timeout ?? 5000;
    const interval = options.interval ?? 50;
    const deadline = Date.now() + timeout;

    let lastError: unknown;

    while (Date.now() < deadline) {
      try {
        const result = fn();
        if (result instanceof Promise) {
          await result;
        }
        return; // Passed
      } catch (err) {
        lastError = err;
        await new Promise((resolve) => setTimeout(resolve, interval));
      }
    }

    const msg = options.message ?? 'Assertion did not pass within timeout';
    const detail = lastError instanceof Error ? lastError.message : String(lastError);
    fail(`${msg}: ${detail}`);
  },

  /**
   * Assert that a promise does NOT resolve within `timeout` ms.
   */
  async neverResolves(promise: Promise<unknown>, timeout = 200, message?: string): Promise<void> {
    let resolved = false;
    let resolvedValue: unknown;

    const raceResult = await Promise.race([
      promise.then((v) => { resolved = true; resolvedValue = v; return 'resolved'; }),
      new Promise<string>((resolve) => setTimeout(() => resolve('timeout'), timeout)),
    ]);

    if (raceResult === 'resolved' || resolved) {
      fail(
        message ?? `Expected promise to not resolve within ${timeout}ms, but it resolved with: ${JSON.stringify(resolvedValue)}`,
      );
    }
  },

  /**
   * Assert that a numeric value is within [min, max] (inclusive).
   */
  withinRange(value: number, min: number, max: number, message?: string): void {
    if (value < min || value > max) {
      fail(
        message ?? `Expected ${value} to be within [${min}, ${max}]`,
        value,
        { min, max },
      );
    }
  },

  /**
   * Assert that `actual` matches a stored snapshot named `name`.
   * On first run (or when UPDATE_SNAPSHOTS=true), writes the snapshot.
   */
  matchesSnapshot(value: unknown, name?: string, message?: string): void {
    const key = name ?? `snapshot_${snapshots.size}`;
    const serialized = serialize(value);

    if (updateSnapshots || process.env['UPDATE_SNAPSHOTS'] === 'true') {
      snapshots.set(key, serialized);
      return;
    }

    if (!snapshots.has(key)) {
      // First run: record
      snapshots.set(key, serialized);
      return;
    }

    const stored = snapshots.get(key)!;
    if (stored !== serialized) {
      fail(
        message ?? `Snapshot '${key}' does not match.\n\nExpected:\n${stored}\n\nReceived:\n${serialized}`,
        serialized,
        stored,
      );
    }
  },

  /**
   * Assert that `actual` array contains all elements in `expected`.
   * Does not require same ordering.
   */
  arrayContaining(actual: unknown[], expected: unknown[], message?: string): void {
    if (!Array.isArray(actual)) {
      fail(message ?? `Expected an array, got ${typeof actual}`, actual, expected);
    }

    for (const item of expected) {
      const found = actual.some((a) => deepContainsCheck(a, item, '') === null);
      if (!found) {
        fail(
          message ?? `Expected array to contain ${JSON.stringify(item)}, but it does not`,
          actual,
          expected,
        );
      }
    }
  },

  /**
   * Assert that `actual` object contains all key-value pairs from `expected`.
   * Extra keys in `actual` are allowed.
   */
  objectContaining(
    actual: Record<string, unknown>,
    expected: Record<string, unknown>,
    message?: string,
  ): void {
    if (!isPlainObject(actual)) {
      fail(message ?? `Expected a plain object, got ${typeof actual}`, actual, expected);
    }

    const err = deepContainsCheck(actual, expected, '');
    if (err) {
      fail(message ?? `objectContaining failed: ${err}`, actual, expected);
    }
  },

  /**
   * Assert that two values are strictly equal.
   */
  equal(actual: unknown, expected: unknown, message?: string): void {
    if (actual !== expected) {
      fail(
        message ?? `Expected ${JSON.stringify(actual)} to equal ${JSON.stringify(expected)}`,
        actual,
        expected,
      );
    }
  },

  /**
   * Assert that a value is truthy.
   */
  ok(value: unknown, message?: string): void {
    if (!value) {
      fail(message ?? `Expected truthy value, got ${JSON.stringify(value)}`);
    }
  },

  /**
   * Assert that a value is null or undefined.
   */
  nil(value: unknown, message?: string): void {
    if (value !== null && value !== undefined) {
      fail(message ?? `Expected null or undefined, got ${JSON.stringify(value)}`, value);
    }
  },

  /**
   * Assert that a value is not null or undefined.
   */
  notNil(value: unknown, message?: string): asserts value is NonNullable<typeof value> {
    if (value === null || value === undefined) {
      fail(message ?? `Expected non-null/undefined value, got ${String(value)}`);
    }
  },

  /**
   * Assert that an array has exactly `length` elements.
   */
  hasLength(actual: { length: number }, length: number, message?: string): void {
    if (actual.length !== length) {
      fail(
        message ?? `Expected length ${length}, got ${actual.length}`,
        actual.length,
        length,
      );
    }
  },

  /**
   * Assert that a function throws (any error).
   */
  async throws(fn: () => unknown, message?: string): Promise<Error> {
    let threw = false;
    let caughtError: unknown;

    try {
      const result = fn();
      if (result instanceof Promise) await result;
    } catch (err) {
      threw = true;
      caughtError = err;
    }

    if (!threw) {
      fail(message ?? 'Expected function to throw, but it did not');
    }

    return caughtError instanceof Error ? caughtError : new Error(String(caughtError));
  },
};

// Export utilities
export { serialize as serializeValue, deepContainsCheck };
