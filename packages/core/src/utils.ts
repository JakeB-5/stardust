/**
 * @stardust/core - Core Utilities
 *
 * General-purpose helpers used throughout the Stardust platform.
 * All functions are pure (no side-effects beyond their documented purpose)
 * and have zero external dependencies.
 */

import type { PlainObject, MaybePromise } from './types.js';

// ---------------------------------------------------------------------------
// Object utilities
// ---------------------------------------------------------------------------

/**
 * Check whether a value is a plain (non-null, non-array) object.
 *
 * @example
 * isPlainObject({})          // true
 * isPlainObject([])          // false
 * isPlainObject(null)        // false
 * isPlainObject(new Date())  // false
 */
export function isPlainObject(value: unknown): value is PlainObject {
  if (typeof value !== 'object' || value === null) return false;
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}

/**
 * Deep-merge `sources` into `target`.
 *
 * - Plain objects are merged recursively.
 * - Arrays and primitives from later sources overwrite earlier values.
 * - `target` is **mutated** and also returned.
 *
 * @example
 * deepMerge({ a: 1, b: { c: 2 } }, { b: { d: 3 } })
 * // → { a: 1, b: { c: 2, d: 3 } }
 */
export function deepMerge<T extends PlainObject>(target: T, ...sources: Partial<T>[]): T {
  for (const source of sources) {
    if (!isPlainObject(source)) continue;

    for (const key of Object.keys(source) as (keyof T)[]) {
      const srcVal = source[key];
      const tgtVal = target[key];

      if (isPlainObject(srcVal) && isPlainObject(tgtVal)) {
        deepMerge(tgtVal as PlainObject, srcVal as PlainObject);
      } else if (srcVal !== undefined) {
        (target as PlainObject)[key as string] = srcVal;
      }
    }
  }
  return target;
}

/**
 * Return a deep clone of `value`.
 * Handles plain objects, arrays, Date, RegExp, Map, Set, and primitives.
 *
 * @example
 * const clone = deepClone({ a: { b: [1, 2] } });
 */
export function deepClone<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date) return new Date(value.getTime()) as unknown as T;
  if (value instanceof RegExp) return new RegExp(value.source, value.flags) as unknown as T;
  if (value instanceof Map) {
    const m = new Map<unknown, unknown>();
    value.forEach((v, k) => m.set(deepClone(k), deepClone(v)));
    return m as unknown as T;
  }
  if (value instanceof Set) {
    const s = new Set<unknown>();
    value.forEach((v) => s.add(deepClone(v)));
    return s as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => deepClone(item)) as unknown as T;
  }
  const result: PlainObject = {};
  for (const key of Object.keys(value as PlainObject)) {
    result[key] = deepClone((value as PlainObject)[key]);
  }
  return result as T;
}

/**
 * Recursively freeze an object so that it becomes deeply immutable.
 *
 * @example
 * const cfg = deepFreeze({ db: { host: 'localhost' } });
 * cfg.db.host = 'other'; // silent in sloppy mode, throws in strict mode
 */
export function deepFreeze<T>(value: T): Readonly<T> {
  if (typeof value !== 'object' || value === null) return value;

  Object.freeze(value);

  for (const key of Object.getOwnPropertyNames(value)) {
    const child = (value as PlainObject)[key];
    if (typeof child === 'object' && child !== null && !Object.isFrozen(child)) {
      deepFreeze(child);
    }
  }

  return value as Readonly<T>;
}

/**
 * Retrieve a nested value using dot-notation path.
 *
 * @example
 * getByPath({ a: { b: { c: 42 } } }, 'a.b.c') // → 42
 * getByPath({ a: 1 }, 'a.b.c', 'default')      // → 'default'
 */
export function getByPath(obj: PlainObject, path: string, defaultValue?: unknown): unknown {
  const parts = path.split('.');
  let current: unknown = obj;

  for (const part of parts) {
    if (current === null || typeof current !== 'object') {
      return defaultValue;
    }
    current = (current as PlainObject)[part];
    if (current === undefined) return defaultValue;
  }

  return current ?? defaultValue;
}

/**
 * Set a nested value using dot-notation path, creating intermediate objects as needed.
 *
 * @example
 * setByPath({}, 'a.b.c', 42) // → { a: { b: { c: 42 } } }
 */
export function setByPath(obj: PlainObject, path: string, value: unknown): PlainObject {
  const parts = path.split('.');
  let current = obj;

  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i]!;
    if (!isPlainObject(current[part])) {
      current[part] = {};
    }
    current = current[part] as PlainObject;
  }

  current[parts[parts.length - 1]!] = value;
  return obj;
}

/**
 * Check whether a value is a class constructor (vs a regular function).
 *
 * @example
 * isClass(class Foo {}) // true
 * isClass(function() {}) // false
 * isClass(() => {})       // false
 */
export function isClass(value: unknown): value is new (...args: unknown[]) => unknown {
  if (typeof value !== 'function') return false;
  const str = Function.prototype.toString.call(value);
  return /^\s*class[\s{]/.test(str);
}

/**
 * Check whether two values are deeply equal.
 * Supports plain objects, arrays, Date, RegExp, Map, Set, and primitives.
 *
 * @example
 * deepEqual({ a: [1, 2] }, { a: [1, 2] }) // true
 */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null) return a === b;
  if (typeof a !== typeof b) return false;

  if (a instanceof Date && b instanceof Date) {
    return a.getTime() === b.getTime();
  }
  if (a instanceof RegExp && b instanceof RegExp) {
    return a.source === b.source && a.flags === b.flags;
  }
  if (a instanceof Map && b instanceof Map) {
    if (a.size !== b.size) return false;
    for (const [k, v] of a) {
      if (!b.has(k) || !deepEqual(v, b.get(k))) return false;
    }
    return true;
  }
  if (a instanceof Set && b instanceof Set) {
    if (a.size !== b.size) return false;
    for (const v of a) {
      if (!b.has(v)) return false;
    }
    return true;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((v, i) => deepEqual(v, b[i]));
  }
  if (typeof a === 'object' && typeof b === 'object') {
    const aKeys = Object.keys(a as object);
    const bKeys = Object.keys(b as object);
    if (aKeys.length !== bKeys.length) return false;
    return aKeys.every((k) =>
      deepEqual((a as PlainObject)[k], (b as PlainObject)[k]),
    );
  }
  return false;
}

// ---------------------------------------------------------------------------
// Async utilities
// ---------------------------------------------------------------------------

/**
 * Pause execution for `ms` milliseconds.
 *
 * @example
 * await sleep(500); // pause for 0.5 s
 */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Options for `retry()`.
 */
export interface RetryOptions {
  /** Maximum number of attempts (default: 3). */
  attempts?: number;
  /** Initial delay in ms before the second attempt (default: 100). */
  delay?: number;
  /** Multiplier applied to the delay on each failure (default: 2). */
  backoff?: number;
  /** Maximum delay in ms regardless of backoff (default: 10_000). */
  maxDelay?: number;
  /** Optional predicate — only retry when this returns `true`. */
  retryWhen?: (err: unknown) => boolean;
  /** Called on each failed attempt before the next retry. */
  onRetry?: (err: unknown, attempt: number) => void;
}

/**
 * Execute `fn` up to `options.attempts` times, with exponential back-off between
 * retries.  Rejects with the last error if all attempts fail.
 *
 * @example
 * const data = await retry(() => fetchRemoteData(), { attempts: 5, delay: 200 });
 */
export async function retry<T>(fn: () => MaybePromise<T>, options: RetryOptions = {}): Promise<T> {
  const {
    attempts = 3,
    delay = 100,
    backoff = 2,
    maxDelay = 10_000,
    retryWhen = () => true,
    onRetry,
  } = options;

  let lastError: unknown;
  let currentDelay = delay;

  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt === attempts || !retryWhen(err)) throw err;
      onRetry?.(err, attempt);
      await sleep(currentDelay);
      currentDelay = Math.min(currentDelay * backoff, maxDelay);
    }
  }

  throw lastError;
}

// ---------------------------------------------------------------------------
// Deferred promise
// ---------------------------------------------------------------------------

/**
 * A `Promise` together with its `resolve` and `reject` handles exposed externally.
 */
export interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T | PromiseLike<T>) => void;
  reject: (reason?: unknown) => void;
}

/**
 * Create a deferred promise whose resolution/rejection can be triggered externally.
 *
 * @example
 * const d = createDeferred<string>();
 * setTimeout(() => d.resolve('hello'), 1000);
 * const result = await d.promise;
 */
export function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;

  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, resolve, reject };
}

/**
 * Race a promise against a timeout, rejecting with a `TimeoutError`-like error
 * if the timeout elapses first.
 *
 * @example
 * const result = await withTimeout(fetchData(), 5000, 'fetchData');
 */
export async function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label = 'operation',
): Promise<T> {
  let timerId!: ReturnType<typeof setTimeout>;

  const timeout = new Promise<never>((_, reject) => {
    timerId = setTimeout(() => {
      reject(new Error(`Operation '${label}' timed out after ${ms}ms`));
    }, ms);
  });

  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timerId);
  }
}

// ---------------------------------------------------------------------------
// Function utilities
// ---------------------------------------------------------------------------

/**
 * Returns a debounced version of `fn` that delays invocation until `wait` ms
 * have elapsed since the last call.
 *
 * @example
 * const save = debounce(() => persist(), 300);
 * window.addEventListener('keyup', save);
 */
export function debounce<T extends (...args: unknown[]) => unknown>(
  fn: T,
  wait: number,
): (...args: Parameters<T>) => void {
  let timer: ReturnType<typeof setTimeout> | undefined;

  return function (this: unknown, ...args: Parameters<T>): void {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      fn.apply(this, args);
    }, wait);
  };
}

/**
 * Returns a throttled version of `fn` that is invoked at most once per `limit` ms.
 *
 * @example
 * const onScroll = throttle(() => updateUI(), 100);
 * window.addEventListener('scroll', onScroll);
 */
export function throttle<T extends (...args: unknown[]) => unknown>(
  fn: T,
  limit: number,
): (...args: Parameters<T>) => void {
  let lastCall = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  return function (this: unknown, ...args: Parameters<T>): void {
    const now = Date.now();
    const remaining = limit - (now - lastCall);

    if (remaining <= 0) {
      clearTimeout(timer);
      timer = undefined;
      lastCall = now;
      fn.apply(this, args);
    } else if (!timer) {
      timer = setTimeout(() => {
        lastCall = Date.now();
        timer = undefined;
        fn.apply(this, args);
      }, remaining);
    }
  };
}

/**
 * Memoize a function so repeated calls with the same arguments return a cached result.
 * Uses a `Map` keyed by JSON-serialised arguments.
 *
 * @example
 * const expensiveCalc = memoize((n: number) => fibonacci(n));
 */
export function memoize<T extends (...args: unknown[]) => unknown>(fn: T): T {
  const cache = new Map<string, unknown>();

  return function (this: unknown, ...args: Parameters<T>): ReturnType<T> {
    const key = JSON.stringify(args);
    if (cache.has(key)) {
      return cache.get(key) as ReturnType<T>;
    }
    const result = fn.apply(this, args) as ReturnType<T>;
    cache.set(key, result);
    return result;
  } as T;
}

/**
 * Call `fn` exactly once; subsequent calls return the result of the first invocation.
 *
 * @example
 * const init = once(() => heavySetup());
 * init(); // runs heavySetup
 * init(); // returns cached result
 */
export function once<T extends (...args: unknown[]) => unknown>(fn: T): T {
  let called = false;
  let result: unknown;

  return function (this: unknown, ...args: Parameters<T>): ReturnType<T> {
    if (!called) {
      called = true;
      result = fn.apply(this, args);
    }
    return result as ReturnType<T>;
  } as T;
}

// ---------------------------------------------------------------------------
// String utilities
// ---------------------------------------------------------------------------

/**
 * Convert a `camelCase` or `PascalCase` string to `kebab-case`.
 *
 * @example
 * toKebabCase('helloWorld') // 'hello-world'
 * toKebabCase('MyComponent') // 'my-component'
 */
export function toKebabCase(str: string): string {
  return str
    .replace(/([A-Z])/g, (m) => `-${m.toLowerCase()}`)
    .replace(/^-/, '');
}

/**
 * Convert a `kebab-case` or `snake_case` string to `camelCase`.
 *
 * @example
 * toCamelCase('hello-world') // 'helloWorld'
 * toCamelCase('my_service')  // 'myService'
 */
export function toCamelCase(str: string): string {
  return str.replace(/[-_](.)/g, (_, c: string) => c.toUpperCase());
}

/**
 * Capitalise the first character of a string.
 *
 * @example
 * capitalize('hello') // 'Hello'
 */
export function capitalize(str: string): string {
  if (!str) return str;
  return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * Truncate a string to `maxLength` characters, appending `ellipsis` if truncated.
 *
 * @example
 * truncate('Hello, World!', 7) // 'Hello, …'
 */
export function truncate(str: string, maxLength: number, ellipsis = '…'): string {
  if (str.length <= maxLength) return str;
  return str.slice(0, maxLength - ellipsis.length) + ellipsis;
}

// ---------------------------------------------------------------------------
// Array utilities
// ---------------------------------------------------------------------------

/**
 * Return a new array with duplicate values removed (using `Set` equality).
 *
 * @example
 * unique([1, 2, 2, 3]) // [1, 2, 3]
 */
export function unique<T>(arr: T[]): T[] {
  return [...new Set(arr)];
}

/**
 * Group an array of items by the result of `keyFn`.
 *
 * @example
 * groupBy(['one', 'two', 'three'], (s) => s.length)
 * // Map { 3 => ['one', 'two'], 5 => ['three'] }
 */
export function groupBy<T, K>(arr: T[], keyFn: (item: T) => K): Map<K, T[]> {
  const map = new Map<K, T[]>();
  for (const item of arr) {
    const key = keyFn(item);
    const group = map.get(key);
    if (group) {
      group.push(item);
    } else {
      map.set(key, [item]);
    }
  }
  return map;
}

/**
 * Split `arr` into chunks of size `size`.
 *
 * @example
 * chunk([1,2,3,4,5], 2) // [[1,2],[3,4],[5]]
 */
export function chunk<T>(arr: T[], size: number): T[][] {
  if (size <= 0) throw new RangeError('chunk size must be > 0');
  const result: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    result.push(arr.slice(i, i + size));
  }
  return result;
}

/**
 * Flatten a nested array one level deep.
 *
 * @example
 * flatten([[1,2],[3,[4]]]) // [1,2,3,[4]]
 */
export function flatten<T>(arr: (T | T[])[]): T[] {
  return ([] as T[]).concat(...arr);
}

// ---------------------------------------------------------------------------
// Type guards
// ---------------------------------------------------------------------------

/** Returns `true` if `value` is a non-null object. */
export function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}

/** Returns `true` if `value` is a function. */
export function isFunction(value: unknown): value is (...args: unknown[]) => unknown {
  return typeof value === 'function';
}

/** Returns `true` if `value` is a string. */
export function isString(value: unknown): value is string {
  return typeof value === 'string';
}

/** Returns `true` if `value` is a finite number. */
export function isNumber(value: unknown): value is number {
  return typeof value === 'number' && isFinite(value);
}

/** Returns `true` if `value` is a boolean. */
export function isBoolean(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

/** Returns `true` if `value` is null or undefined. */
export function isNullish(value: unknown): value is null | undefined {
  return value === null || value === undefined;
}

/** Returns `true` if `value` is a Promise. */
export function isPromise<T = unknown>(value: unknown): value is Promise<T> {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Promise<T>).then === 'function'
  );
}
