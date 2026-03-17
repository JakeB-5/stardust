import { describe, it, expect } from 'vitest';
import { ok, err, isOk, isErr, Result } from '../result.js';

// ---------------------------------------------------------------------------
// Constructors
// ---------------------------------------------------------------------------
describe('ok()', () => {
  it('creates an Ok result', () => {
    const r = ok(42);
    expect(r._tag).toBe('Ok');
    expect(r.value).toBe(42);
  });

  it('isOk() returns true', () => {
    expect(ok(1).isOk()).toBe(true);
  });

  it('isErr() returns false', () => {
    expect(ok(1).isErr()).toBe(false);
  });
});

describe('err()', () => {
  it('creates an Err result', () => {
    const r = err('oops');
    expect(r._tag).toBe('Err');
    expect(r.error).toBe('oops');
  });

  it('isOk() returns false', () => {
    expect(err('x').isOk()).toBe(false);
  });

  it('isErr() returns true', () => {
    expect(err('x').isErr()).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Type guards
// ---------------------------------------------------------------------------
describe('isOk / isErr', () => {
  it('isOk returns true for Ok', () => {
    expect(isOk(ok(1))).toBe(true);
  });

  it('isOk returns false for Err', () => {
    expect(isOk(err('x'))).toBe(false);
  });

  it('isErr returns true for Err', () => {
    expect(isErr(err('x'))).toBe(true);
  });

  it('isErr returns false for Ok', () => {
    expect(isErr(ok(1))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// map
// ---------------------------------------------------------------------------
describe('map()', () => {
  it('transforms the Ok value', () => {
    const r = ok(5).map((n) => n * 2);
    expect(r.value).toBe(10);
  });

  it('does nothing on Err', () => {
    const r = err<string>('fail').map((n: never) => n);
    expect(r.error).toBe('fail');
  });
});

// ---------------------------------------------------------------------------
// mapErr
// ---------------------------------------------------------------------------
describe('mapErr()', () => {
  it('transforms the Err value', () => {
    const r = err('fail').mapErr((e) => e.toUpperCase());
    expect(r.error).toBe('FAIL');
  });

  it('does nothing on Ok', () => {
    const r = ok(5).mapErr((_e: never) => 'new error');
    expect(r.value).toBe(5);
  });
});

// ---------------------------------------------------------------------------
// flatMap
// ---------------------------------------------------------------------------
describe('flatMap()', () => {
  it('chains Ok results', () => {
    const r = ok(5).flatMap((n) => ok(n * 2));
    expect(r.value).toBe(10);
  });

  it('short-circuits on Err from chain', () => {
    const r = ok(5).flatMap((_n) => err('chain error'));
    expect(r.error).toBe('chain error');
  });

  it('does nothing on initial Err', () => {
    const r = err<string>('initial').flatMap((_n: never) => ok(42));
    expect(r.error).toBe('initial');
  });
});

// ---------------------------------------------------------------------------
// unwrap
// ---------------------------------------------------------------------------
describe('unwrap()', () => {
  it('returns value for Ok', () => {
    expect(ok(42).unwrap()).toBe(42);
  });

  it('throws for Err', () => {
    expect(() => err('oops').unwrap()).toThrow();
  });

  it('error message includes the Err value', () => {
    expect(() => err('my error').unwrap()).toThrow('my error');
  });
});

// ---------------------------------------------------------------------------
// unwrapOr
// ---------------------------------------------------------------------------
describe('unwrapOr()', () => {
  it('returns value for Ok', () => {
    expect(ok(42).unwrapOr(0)).toBe(42);
  });

  it('returns default for Err', () => {
    expect(err('fail').unwrapOr(99)).toBe(99);
  });
});

// ---------------------------------------------------------------------------
// unwrapOrElse
// ---------------------------------------------------------------------------
describe('unwrapOrElse()', () => {
  it('returns value for Ok', () => {
    expect(ok(42).unwrapOrElse(() => 0)).toBe(42);
  });

  it('calls fn with error for Err', () => {
    const r = err('fail').unwrapOrElse((e) => `handled: ${e}`);
    expect(r).toBe('handled: fail');
  });
});

// ---------------------------------------------------------------------------
// unwrapErr
// ---------------------------------------------------------------------------
describe('unwrapErr()', () => {
  it('returns error for Err', () => {
    expect(err('oops').unwrapErr()).toBe('oops');
  });

  it('throws for Ok', () => {
    expect(() => ok(42).unwrapErr()).toThrow();
  });
});

// ---------------------------------------------------------------------------
// match
// ---------------------------------------------------------------------------
describe('match()', () => {
  it('calls ok branch for Ok', () => {
    const r = ok(5).match({
      ok: (v) => `value: ${v}`,
      err: (_e) => 'error',
    });
    expect(r).toBe('value: 5');
  });

  it('calls err branch for Err', () => {
    const r = err('fail').match({
      ok: (_v: never) => 'ok',
      err: (e) => `error: ${e}`,
    });
    expect(r).toBe('error: fail');
  });
});

// ---------------------------------------------------------------------------
// toJSON
// ---------------------------------------------------------------------------
describe('toJSON()', () => {
  it('serialises Ok', () => {
    expect(ok(42).toJSON()).toEqual({ ok: true, value: 42 });
  });

  it('serialises Err', () => {
    expect(err('oops').toJSON()).toEqual({ ok: false, error: 'oops' });
  });
});

// ---------------------------------------------------------------------------
// Result.all
// ---------------------------------------------------------------------------
describe('Result.all()', () => {
  it('returns Ok with all values when all succeed', () => {
    const r = Result.all([ok(1), ok(2), ok(3)]);
    expect(r.unwrap()).toEqual([1, 2, 3]);
  });

  it('returns the first Err when any fails', () => {
    const r = Result.all([ok(1), err('oops'), ok(3)]);
    expect(r.unwrapErr()).toBe('oops');
  });

  it('returns Ok([]) for empty array', () => {
    const r = Result.all([]);
    expect(r.unwrap()).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Result.any
// ---------------------------------------------------------------------------
describe('Result.any()', () => {
  it('returns the first Ok', () => {
    const r = Result.any([err('a'), ok(2), ok(3)]);
    expect(r.unwrap()).toBe(2);
  });

  it('returns the last Err when all fail', () => {
    const r = Result.any([err('a'), err('b')]);
    expect(r.unwrapErr()).toBe('b');
  });
});

// ---------------------------------------------------------------------------
// Result.tryCatch
// ---------------------------------------------------------------------------
describe('Result.tryCatch()', () => {
  it('returns Ok when function succeeds', () => {
    const r = Result.tryCatch(() => JSON.parse('{"x":1}'));
    expect(r.isOk()).toBe(true);
    expect((r.unwrap() as { x: number }).x).toBe(1);
  });

  it('returns Err when function throws', () => {
    const r = Result.tryCatch(() => JSON.parse('invalid json'));
    expect(r.isErr()).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Result.tryAsync
// ---------------------------------------------------------------------------
describe('Result.tryAsync()', () => {
  it('returns Ok for resolved promise', async () => {
    const r = await Result.tryAsync(() => Promise.resolve(42));
    expect(r.unwrap()).toBe(42);
  });

  it('returns Err for rejected promise', async () => {
    const r = await Result.tryAsync(() => Promise.reject(new Error('async fail')));
    expect(r.isErr()).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Result.toNullable
// ---------------------------------------------------------------------------
describe('Result.toNullable()', () => {
  it('returns value for Ok', () => {
    expect(Result.toNullable(ok(42))).toBe(42);
  });

  it('returns null for Err', () => {
    expect(Result.toNullable(err('x'))).toBe(null);
  });
});

// ---------------------------------------------------------------------------
// Result.fromNullable
// ---------------------------------------------------------------------------
describe('Result.fromNullable()', () => {
  it('returns Ok for non-null value', () => {
    expect(Result.fromNullable(42, 'missing').unwrap()).toBe(42);
  });

  it('returns Err for null', () => {
    expect(Result.fromNullable(null, 'missing').unwrapErr()).toBe('missing');
  });

  it('returns Err for undefined', () => {
    expect(Result.fromNullable(undefined, 'missing').unwrapErr()).toBe('missing');
  });
});

// ---------------------------------------------------------------------------
// Result.transposeAsync
// ---------------------------------------------------------------------------
describe('Result.transposeAsync()', () => {
  it('unwraps Ok<Promise<T>> to Ok<T>', async () => {
    const r = await Result.transposeAsync(ok(Promise.resolve(42)));
    expect(r.unwrap()).toBe(42);
  });

  it('returns Err unchanged', async () => {
    const r = await Result.transposeAsync(err('fail') as unknown as ReturnType<typeof ok<Promise<number>>>);
    expect(r.isErr()).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Result.map (static)
// ---------------------------------------------------------------------------
describe('Result.map() (static)', () => {
  it('transforms Ok value', () => {
    const r = Result.map(ok(5), (n) => n * 2);
    expect(r.unwrap()).toBe(10);
  });

  it('passes through Err unchanged', () => {
    const r = Result.map(err('fail') as Result<number, string>, (n) => n * 2);
    expect(r.isErr()).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Result.chain
// ---------------------------------------------------------------------------
describe('Result.chain()', () => {
  it('chains results', () => {
    const r = Result.chain(ok(5), (n) => (n > 0 ? ok(n * 2) : err('negative')));
    expect(r.unwrap()).toBe(10);
  });

  it('short-circuits on err', () => {
    const r = Result.chain(err('fail') as Result<number, string>, (n) => ok(n * 2));
    expect(r.isErr()).toBe(true);
  });
});
