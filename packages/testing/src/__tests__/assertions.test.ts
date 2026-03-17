/**
 * @stardust/testing - assertions.test.ts
 */

import { describe, it, expect } from 'vitest';
import { assert, AssertionError, serializeValue } from '../assertions.js';

// ---------------------------------------------------------------------------
// Helper: expect an assertion to throw AssertionError
// ---------------------------------------------------------------------------
function expectAssertionError(fn: () => unknown): AssertionError {
  let caught: unknown;
  try {
    fn();
  } catch (e) {
    caught = e;
  }
  expect(caught).toBeInstanceOf(AssertionError);
  return caught as AssertionError;
}

async function expectAsyncAssertionError(fn: () => Promise<unknown>): Promise<AssertionError> {
  let caught: unknown;
  try {
    await fn();
  } catch (e) {
    caught = e;
  }
  expect(caught).toBeInstanceOf(AssertionError);
  return caught as AssertionError;
}

// ---------------------------------------------------------------------------
// AssertionError
// ---------------------------------------------------------------------------

describe('AssertionError', () => {
  it('has name AssertionError', () => {
    const err = new AssertionError('test message');
    expect(err.name).toBe('AssertionError');
  });

  it('stores actual and expected', () => {
    const err = new AssertionError('msg', 'actual', 'expected');
    expect(err.actual).toBe('actual');
    expect(err.expected).toBe('expected');
  });

  it('is an Error instance', () => {
    expect(new AssertionError('x')).toBeInstanceOf(Error);
  });

  it('message is accessible', () => {
    const err = new AssertionError('custom message');
    expect(err.message).toBe('custom message');
  });
});

// ---------------------------------------------------------------------------
// assert.deepContains
// ---------------------------------------------------------------------------

describe('assert.deepContains()', () => {
  it('passes when actual contains all expected properties', () => {
    expect(() =>
      assert.deepContains({ a: 1, b: 2, c: 3 }, { a: 1, b: 2 })
    ).not.toThrow();
  });

  it('passes for equal primitives', () => {
    expect(() => assert.deepContains(42, 42)).not.toThrow();
  });

  it('passes for nested object match', () => {
    expect(() =>
      assert.deepContains({ user: { name: 'Alice', age: 30 } }, { user: { name: 'Alice' } })
    ).not.toThrow();
  });

  it('throws when a property value mismatches', () => {
    expectAssertionError(() => assert.deepContains({ a: 1 }, { a: 2 }));
  });

  it('throws when expected property is missing', () => {
    expectAssertionError(() => assert.deepContains({ a: 1 }, { b: 1 }));
  });

  it('throws with custom message when provided', () => {
    const err = expectAssertionError(() =>
      assert.deepContains({ a: 1 }, { a: 2 }, 'custom msg')
    );
    expect(err.message).toContain('custom msg');
  });

  it('passes for array subset matching', () => {
    expect(() => assert.deepContains([1, 2, 3], [1, 2])).not.toThrow();
  });

  it('throws when array is shorter than expected', () => {
    expectAssertionError(() => assert.deepContains([1], [1, 2, 3]));
  });

  it('passes for null equality', () => {
    expect(() => assert.deepContains(null, null)).not.toThrow();
  });

  it('throws when actual is not an object but expected is', () => {
    expectAssertionError(() => assert.deepContains('string', { key: 'val' }));
  });
});

// ---------------------------------------------------------------------------
// assert.matchesSchema
// ---------------------------------------------------------------------------

describe('assert.matchesSchema()', () => {
  const validSchema = {
    validate: (data: unknown) => ({ valid: typeof data === 'string' }),
  };

  const invalidSchema = {
    validate: (_data: unknown) => ({
      valid: false,
      errors: [{ message: 'must be a string' }],
    }),
  };

  it('passes when data matches schema', () => {
    expect(() => assert.matchesSchema('hello', validSchema)).not.toThrow();
  });

  it('throws when schema validation fails', async () => {
    expectAssertionError(() => assert.matchesSchema(42, invalidSchema));
  });

  it('throws when schema has no .validate() method', () => {
    expectAssertionError(() => assert.matchesSchema('x', { notValidate: () => {} }));
  });

  it('includes error messages in failure output', () => {
    const err = expectAssertionError(() => assert.matchesSchema(42, invalidSchema));
    expect(err.message).toContain('must be a string');
  });
});

// ---------------------------------------------------------------------------
// assert.throwsWithCode
// ---------------------------------------------------------------------------

describe('assert.throwsWithCode()', () => {
  it('passes when function throws StardustError with expected code', async () => {
    const { StardustError } = await import('@stardust/core');
    await expect(
      assert.throwsWithCode(
        () => { throw new StardustError('NOT_FOUND', 'Resource not found'); },
        'NOT_FOUND',
      )
    ).resolves.toBeDefined();
  });

  it('returned error has the correct code', async () => {
    const { StardustError } = await import('@stardust/core');
    const err = await assert.throwsWithCode(
      () => { throw new StardustError('VALIDATION_ERROR', 'bad input'); },
      'VALIDATION_ERROR',
    );
    expect(err.code).toBe('VALIDATION_ERROR');
  });

  it('throws AssertionError when function does not throw', async () => {
    await expectAsyncAssertionError(() =>
      assert.throwsWithCode(() => {}, 'SOME_CODE')
    );
  });

  it('throws AssertionError when error code does not match', async () => {
    const { StardustError } = await import('@stardust/core');
    await expectAsyncAssertionError(() =>
      assert.throwsWithCode(
        () => { throw new StardustError('WRONG_CODE', 'msg'); },
        'EXPECTED_CODE',
      )
    );
  });

  it('throws AssertionError when thrown error is not StardustError', async () => {
    await expectAsyncAssertionError(() =>
      assert.throwsWithCode(
        () => { throw new Error('plain error'); },
        'SOME_CODE',
      )
    );
  });

  it('handles async functions', async () => {
    const { StardustError } = await import('@stardust/core');
    await expect(
      assert.throwsWithCode(
        async () => { throw new StardustError('ASYNC_ERROR', 'async'); },
        'ASYNC_ERROR',
      )
    ).resolves.toBeDefined();
  });
});

// ---------------------------------------------------------------------------
// assert.eventually
// ---------------------------------------------------------------------------

describe('assert.eventually()', () => {
  it('passes when assertion succeeds immediately', async () => {
    await expect(assert.eventually(() => { expect(1).toBe(1); })).resolves.toBeUndefined();
  });

  it('retries until assertion passes', async () => {
    let count = 0;
    await assert.eventually(
      () => {
        count++;
        if (count < 3) throw new Error('not yet');
      },
      { timeout: 500, interval: 10 },
    );
    expect(count).toBeGreaterThanOrEqual(3);
  });

  it('throws AssertionError when timeout exceeded', async () => {
    await expectAsyncAssertionError(() =>
      assert.eventually(
        () => { throw new Error('always fails'); },
        { timeout: 50, interval: 10 },
      )
    );
  });

  it('works with async assertion functions', async () => {
    await expect(
      assert.eventually(async () => { expect(true).toBe(true); })
    ).resolves.toBeUndefined();
  });

  it('accepts custom message', async () => {
    const err = await expectAsyncAssertionError(() =>
      assert.eventually(
        () => { throw new Error('fail'); },
        { timeout: 30, interval: 10, message: 'custom timeout message' },
      )
    );
    expect(err.message).toContain('custom timeout message');
  });
}, 10000);

// ---------------------------------------------------------------------------
// assert.neverResolves
// ---------------------------------------------------------------------------

describe('assert.neverResolves()', () => {
  it('passes when promise does not resolve within timeout', async () => {
    const p = new Promise<void>((resolve) => setTimeout(resolve, 5000));
    await expect(assert.neverResolves(p, 50)).resolves.toBeUndefined();
  });

  it('throws AssertionError when promise resolves quickly', async () => {
    const p = Promise.resolve(42);
    await expectAsyncAssertionError(() => assert.neverResolves(p, 200));
  });
});

// ---------------------------------------------------------------------------
// assert.withinRange
// ---------------------------------------------------------------------------

describe('assert.withinRange()', () => {
  it('passes when value is within range', () => {
    expect(() => assert.withinRange(5, 1, 10)).not.toThrow();
  });

  it('passes at exact boundaries', () => {
    expect(() => assert.withinRange(1, 1, 10)).not.toThrow();
    expect(() => assert.withinRange(10, 1, 10)).not.toThrow();
  });

  it('throws when value is below range', () => {
    expectAssertionError(() => assert.withinRange(0, 1, 10));
  });

  it('throws when value is above range', () => {
    expectAssertionError(() => assert.withinRange(11, 1, 10));
  });

  it('accepts custom message', () => {
    const err = expectAssertionError(() =>
      assert.withinRange(99, 0, 10, 'out of bounds')
    );
    expect(err.message).toContain('out of bounds');
  });
});

// ---------------------------------------------------------------------------
// assert.matchesSnapshot
// ---------------------------------------------------------------------------

describe('assert.matchesSnapshot()', () => {
  it('passes on first call (creates snapshot)', () => {
    expect(() => assert.matchesSnapshot({ x: 1, y: 2 }, 'basic-snapshot')).not.toThrow();
  });

  it('passes on second call with same value', () => {
    assert.matchesSnapshot([1, 2, 3], 'array-snapshot');
    expect(() => assert.matchesSnapshot([1, 2, 3], 'array-snapshot')).not.toThrow();
  });

  it('throws when snapshot value changes', () => {
    assert.matchesSnapshot({ a: 1 }, 'change-test');
    expectAssertionError(() => assert.matchesSnapshot({ a: 2 }, 'change-test'));
  });
});

// ---------------------------------------------------------------------------
// assert.arrayContaining
// ---------------------------------------------------------------------------

describe('assert.arrayContaining()', () => {
  it('passes when array contains all expected items', () => {
    expect(() => assert.arrayContaining([1, 2, 3, 4], [2, 4])).not.toThrow();
  });

  it('passes with object elements using deep match', () => {
    expect(() =>
      assert.arrayContaining(
        [{ id: 1, name: 'a' }, { id: 2, name: 'b' }],
        [{ id: 1 }],
      )
    ).not.toThrow();
  });

  it('throws when an expected item is missing', () => {
    expectAssertionError(() => assert.arrayContaining([1, 2], [3]));
  });

  it('throws when actual is not an array', () => {
    expectAssertionError(() =>
      assert.arrayContaining('not array' as unknown as unknown[], [1])
    );
  });
});

// ---------------------------------------------------------------------------
// assert.objectContaining
// ---------------------------------------------------------------------------

describe('assert.objectContaining()', () => {
  it('passes when object contains all expected keys', () => {
    expect(() =>
      assert.objectContaining({ a: 1, b: 2, c: 3 }, { a: 1, b: 2 })
    ).not.toThrow();
  });

  it('throws when key value mismatches', () => {
    expectAssertionError(() =>
      assert.objectContaining({ a: 1 }, { a: 2 })
    );
  });

  it('throws when actual is not an object', () => {
    expectAssertionError(() =>
      assert.objectContaining('string' as unknown as Record<string, unknown>, { a: 1 })
    );
  });
});

// ---------------------------------------------------------------------------
// assert.equal
// ---------------------------------------------------------------------------

describe('assert.equal()', () => {
  it('passes for strictly equal values', () => {
    expect(() => assert.equal(42, 42)).not.toThrow();
    expect(() => assert.equal('hello', 'hello')).not.toThrow();
  });

  it('throws for different values', () => {
    expectAssertionError(() => assert.equal(1, 2));
  });

  it('uses strict equality (no coercion)', () => {
    expectAssertionError(() => assert.equal(1 as unknown, '1'));
  });
});

// ---------------------------------------------------------------------------
// assert.ok
// ---------------------------------------------------------------------------

describe('assert.ok()', () => {
  it('passes for truthy values', () => {
    expect(() => assert.ok(1)).not.toThrow();
    expect(() => assert.ok('hello')).not.toThrow();
    expect(() => assert.ok({})).not.toThrow();
    expect(() => assert.ok(true)).not.toThrow();
  });

  it('throws for falsy values', () => {
    expectAssertionError(() => assert.ok(0));
    expectAssertionError(() => assert.ok(''));
    expectAssertionError(() => assert.ok(false));
    expectAssertionError(() => assert.ok(null));
  });
});

// ---------------------------------------------------------------------------
// assert.nil
// ---------------------------------------------------------------------------

describe('assert.nil()', () => {
  it('passes for null', () => {
    expect(() => assert.nil(null)).not.toThrow();
  });

  it('passes for undefined', () => {
    expect(() => assert.nil(undefined)).not.toThrow();
  });

  it('throws for non-null values', () => {
    expectAssertionError(() => assert.nil(0));
    expectAssertionError(() => assert.nil(''));
    expectAssertionError(() => assert.nil(false));
  });
});

// ---------------------------------------------------------------------------
// assert.notNil
// ---------------------------------------------------------------------------

describe('assert.notNil()', () => {
  it('passes for non-null values', () => {
    expect(() => assert.notNil(0)).not.toThrow();
    expect(() => assert.notNil('')).not.toThrow();
    expect(() => assert.notNil(false)).not.toThrow();
    expect(() => assert.notNil({})).not.toThrow();
  });

  it('throws for null', () => {
    expectAssertionError(() => assert.notNil(null));
  });

  it('throws for undefined', () => {
    expectAssertionError(() => assert.notNil(undefined));
  });
});

// ---------------------------------------------------------------------------
// assert.hasLength
// ---------------------------------------------------------------------------

describe('assert.hasLength()', () => {
  it('passes when array has correct length', () => {
    expect(() => assert.hasLength([1, 2, 3], 3)).not.toThrow();
  });

  it('passes for string length', () => {
    expect(() => assert.hasLength('hello', 5)).not.toThrow();
  });

  it('throws when length differs', () => {
    expectAssertionError(() => assert.hasLength([1, 2], 5));
  });
});

// ---------------------------------------------------------------------------
// assert.throws
// ---------------------------------------------------------------------------

describe('assert.throws()', () => {
  it('passes when function throws', async () => {
    const err = await assert.throws(() => { throw new Error('oops'); });
    expect(err.message).toBe('oops');
  });

  it('passes when async function throws', async () => {
    const err = await assert.throws(async () => { throw new Error('async oops'); });
    expect(err.message).toBe('async oops');
  });

  it('throws AssertionError when function does not throw', async () => {
    await expectAsyncAssertionError(() => assert.throws(() => {}));
  });

  it('wraps non-Error throws in Error', async () => {
    const err = await assert.throws(() => { throw 'string error'; });
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toContain('string error');
  });
});

// ---------------------------------------------------------------------------
// serializeValue
// ---------------------------------------------------------------------------

describe('serializeValue()', () => {
  it('serializes null', () => {
    expect(serializeValue(null)).toBe('null');
  });

  it('serializes undefined', () => {
    expect(serializeValue(undefined)).toBe('undefined');
  });

  it('serializes strings with quotes', () => {
    expect(serializeValue('hello')).toBe('"hello"');
  });

  it('serializes numbers', () => {
    expect(serializeValue(42)).toBe('42');
  });

  it('serializes booleans', () => {
    expect(serializeValue(true)).toBe('true');
    expect(serializeValue(false)).toBe('false');
  });

  it('serializes empty array as []', () => {
    expect(serializeValue([])).toBe('[]');
  });

  it('serializes empty object as {}', () => {
    expect(serializeValue({})).toBe('{}');
  });

  it('serializes Date objects', () => {
    const d = new Date('2024-01-01T00:00:00.000Z');
    expect(serializeValue(d)).toContain('Date(');
  });

  it('serializes nested objects with sorted keys', () => {
    const result = serializeValue({ b: 2, a: 1 });
    const aIdx = result.indexOf('"a"');
    const bIdx = result.indexOf('"b"');
    expect(aIdx).toBeLessThan(bIdx);
  });
});
