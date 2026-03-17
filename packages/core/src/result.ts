/**
 * @stardust/core - Result Type
 *
 * A discriminated union for explicit error handling without exceptions.
 * Inspired by Rust's `Result<T, E>` and fp-ts `Either`.
 *
 * @example
 * ```ts
 * function divide(a: number, b: number): Result<number, string> {
 *   if (b === 0) return err('Division by zero');
 *   return ok(a / b);
 * }
 *
 * const result = divide(10, 2)
 *   .map(n => n * 2)
 *   .unwrapOr(0); // 10
 * ```
 */

// ---------------------------------------------------------------------------
// Core types
// ---------------------------------------------------------------------------

/** The Ok variant — represents a successful result. */
export interface Ok<T> {
  readonly _tag: 'Ok';
  readonly value: T;

  isOk(): this is Ok<T>;
  isErr(): this is Err<never>;

  map<U>(fn: (value: T) => U): Ok<U>;
  mapErr<F>(fn: (err: never) => F): Ok<T>;
  flatMap<U, F>(fn: (value: T) => Result<U, F>): Result<U, F>;

  unwrap(): T;
  unwrapOr(_defaultValue: T): T;
  unwrapOrElse(_fn: (err: never) => T): T;
  unwrapErr(): never;

  match<U>(cases: { ok: (value: T) => U; err: (err: never) => U }): U;

  toJSON(): { ok: true; value: T };
}

/** The Err variant — represents a failed result. */
export interface Err<E> {
  readonly _tag: 'Err';
  readonly error: E;

  isOk(): this is Ok<never>;
  isErr(): this is Err<E>;

  map<U>(_fn: (value: never) => U): Err<E>;
  mapErr<F>(fn: (err: E) => F): Err<F>;
  flatMap<U, F>(_fn: (value: never) => Result<U, F>): Err<E>;

  unwrap(): never;
  unwrapOr<T>(defaultValue: T): T;
  unwrapOrElse<T>(fn: (err: E) => T): T;
  unwrapErr(): E;

  match<U>(cases: { ok: (value: never) => U; err: (err: E) => U }): U;

  toJSON(): { ok: false; error: E };
}

/** A `Result` is either `Ok<T>` or `Err<E>`. */
export type Result<T, E = Error> = Ok<T> | Err<E>;

// ---------------------------------------------------------------------------
// Ok implementation
// ---------------------------------------------------------------------------

class OkImpl<T> implements Ok<T> {
  readonly _tag = 'Ok' as const;

  constructor(readonly value: T) {}

  isOk(): this is Ok<T> {
    return true;
  }

  isErr(): this is Err<never> {
    return false;
  }

  map<U>(fn: (value: T) => U): Ok<U> {
    return new OkImpl(fn(this.value));
  }

  mapErr<F>(_fn: (err: never) => F): Ok<T> {
    return this;
  }

  flatMap<U, F>(fn: (value: T) => Result<U, F>): Result<U, F> {
    return fn(this.value);
  }

  unwrap(): T {
    return this.value;
  }

  unwrapOr(_defaultValue: T): T {
    return this.value;
  }

  unwrapOrElse(_fn: (err: never) => T): T {
    return this.value;
  }

  unwrapErr(): never {
    throw new Error(`Called unwrapErr() on an Ok value: ${String(this.value)}`);
  }

  match<U>(cases: { ok: (value: T) => U; err: (err: never) => U }): U {
    return cases.ok(this.value);
  }

  toJSON(): { ok: true; value: T } {
    return { ok: true, value: this.value };
  }

  toString(): string {
    return `Ok(${String(this.value)})`;
  }
}

// ---------------------------------------------------------------------------
// Err implementation
// ---------------------------------------------------------------------------

class ErrImpl<E> implements Err<E> {
  readonly _tag = 'Err' as const;

  constructor(readonly error: E) {}

  isOk(): this is Ok<never> {
    return false;
  }

  isErr(): this is Err<E> {
    return true;
  }

  map<U>(_fn: (value: never) => U): Err<E> {
    return this;
  }

  mapErr<F>(fn: (err: E) => F): Err<F> {
    return new ErrImpl(fn(this.error));
  }

  flatMap<U, F>(_fn: (value: never) => Result<U, F>): Err<E> {
    return this;
  }

  unwrap(): never {
    const msg =
      this.error instanceof Error
        ? this.error.message
        : String(this.error);
    throw new Error(`Called unwrap() on an Err value: ${msg}`);
  }

  unwrapOr<T>(defaultValue: T): T {
    return defaultValue;
  }

  unwrapOrElse<T>(fn: (err: E) => T): T {
    return fn(this.error);
  }

  unwrapErr(): E {
    return this.error;
  }

  match<U>(cases: { ok: (value: never) => U; err: (err: E) => U }): U {
    return cases.err(this.error);
  }

  toJSON(): { ok: false; error: E } {
    return { ok: false, error: this.error };
  }

  toString(): string {
    return `Err(${String(this.error)})`;
  }
}

// ---------------------------------------------------------------------------
// Constructors
// ---------------------------------------------------------------------------

/**
 * Construct an `Ok` result.
 *
 * @example
 * const result = ok(42);
 * result.isOk(); // true
 * result.unwrap(); // 42
 */
export function ok<T>(value: T): Ok<T> {
  return new OkImpl(value);
}

/**
 * Construct an `Err` result.
 *
 * @example
 * const result = err(new Error('oops'));
 * result.isErr(); // true
 * result.unwrapErr(); // Error: oops
 */
export function err<E>(error: E): Err<E> {
  return new ErrImpl(error);
}

// ---------------------------------------------------------------------------
// Type guards
// ---------------------------------------------------------------------------

/**
 * Type guard — returns `true` if `result` is `Ok<T>`.
 *
 * @example
 * if (isOk(result)) {
 *   console.log(result.value);
 * }
 */
export function isOk<T, E>(result: Result<T, E>): result is Ok<T> {
  return result._tag === 'Ok';
}

/**
 * Type guard — returns `true` if `result` is `Err<E>`.
 *
 * @example
 * if (isErr(result)) {
 *   console.error(result.error);
 * }
 */
export function isErr<T, E>(result: Result<T, E>): result is Err<E> {
  return result._tag === 'Err';
}

// ---------------------------------------------------------------------------
// Static combinators (attached as namespace for ergonomics)
// ---------------------------------------------------------------------------

export namespace Result {
  /**
   * Collect an array of Results into a single Result of an array.
   * If **any** result is `Err`, the first `Err` is returned immediately.
   *
   * @example
   * Result.all([ok(1), ok(2), ok(3)]) // Ok([1, 2, 3])
   * Result.all([ok(1), err('oops')])  // Err('oops')
   */
  export function all<T, E>(results: Result<T, E>[]): Result<T[], E> {
    const values: T[] = [];
    for (const r of results) {
      if (r.isErr()) return r as Err<E>;
      values.push((r as Ok<T>).value);
    }
    return ok(values);
  }

  /**
   * Return the first `Ok` from `results`, or the last `Err` if all fail.
   *
   * @example
   * Result.any([err('a'), ok(2), ok(3)]) // Ok(2)
   * Result.any([err('a'), err('b')])      // Err('b')
   */
  export function any<T, E>(results: Result<T, E>[]): Result<T, E> {
    let lastErr: Err<E> | undefined;
    for (const r of results) {
      if (r.isOk()) return r;
      lastErr = r as Err<E>;
    }
    if (lastErr) return lastErr;
    return err(new Error('Result.any called with empty array') as unknown as E);
  }

  /**
   * Wrap a function that may throw into a `Result`.
   * The error is captured as-is (usually an `Error`).
   *
   * @example
   * const r = Result.try(() => JSON.parse(input));
   * if (r.isErr()) console.error('parse failed:', r.error);
   */
  export function tryCatch<T>(fn: () => T): Result<T, unknown> {
    try {
      return ok(fn());
    } catch (e) {
      return err(e);
    }
  }

  /**
   * Async version of `Result.try`.
   *
   * @example
   * const r = await Result.tryAsync(() => fetch('/api'));
   */
  export async function tryAsync<T>(fn: () => Promise<T>): Promise<Result<T, unknown>> {
    try {
      return ok(await fn());
    } catch (e) {
      return err(e);
    }
  }

  /**
   * Convert a `Result<T, E>` to a nullable value, discarding the error.
   *
   * @example
   * Result.toNullable(ok(42))   // 42
   * Result.toNullable(err('x')) // null
   */
  export function toNullable<T, E>(result: Result<T, E>): T | null {
    return result.isOk() ? result.value : null;
  }

  /**
   * Convert a nullable value to a `Result`, using `errorValue` for `null`/`undefined`.
   *
   * @example
   * Result.fromNullable(42, 'missing')   // Ok(42)
   * Result.fromNullable(null, 'missing') // Err('missing')
   */
  export function fromNullable<T, E>(
    value: T | null | undefined,
    errorValue: E,
  ): Result<T, E> {
    return value !== null && value !== undefined ? ok(value) : err(errorValue);
  }

  /**
   * Transpose a `Result<Promise<T>, E>` into a `Promise<Result<T, E>>`.
   *
   * @example
   * const r: Result<Promise<number>, string> = ok(Promise.resolve(42));
   * const settled = await Result.transposeAsync(r); // Ok(42)
   */
  export async function transposeAsync<T, E>(
    result: Result<Promise<T>, E>,
  ): Promise<Result<T, E>> {
    if (result.isErr()) return result as Err<E>;
    try {
      return ok(await result.value);
    } catch (e) {
      return err(e as E);
    }
  }

  /**
   * Apply a function to the value of an Ok, returning a new Result.
   * Catches synchronous exceptions from `fn` and wraps them as Err.
   *
   * @example
   * Result.map(ok('{"x":1}'), JSON.parse) // Ok({ x: 1 })
   */
  export function map<T, U, E>(result: Result<T, E>, fn: (value: T) => U): Result<U, E> {
    if (result.isErr()) return result as unknown as Err<E>;
    try {
      return ok(fn(result.value));
    } catch (e) {
      return err(e as E);
    }
  }

  /**
   * Chain Results — alias for `flatMap`.
   *
   * @example
   * Result.chain(ok(5), n => n > 0 ? ok(n) : err('negative'))
   */
  export function chain<T, U, E>(
    result: Result<T, E>,
    fn: (value: T) => Result<U, E>,
  ): Result<U, E> {
    return result.flatMap(fn);
  }
}
