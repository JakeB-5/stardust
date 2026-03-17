import { describe, it, expect, vi } from 'vitest';
import {
  isPlainObject,
  deepMerge,
  deepClone,
  deepFreeze,
  getByPath,
  setByPath,
  isClass,
  deepEqual,
  sleep,
  retry,
  createDeferred,
  withTimeout,
  debounce,
  throttle,
  memoize,
  once,
  toKebabCase,
  toCamelCase,
  capitalize,
  truncate,
  unique,
  groupBy,
  chunk,
  flatten,
  isObject,
  isFunction,
  isString,
  isNumber,
  isBoolean,
  isNullish,
  isPromise,
} from '../utils.js';

// ---------------------------------------------------------------------------
// isPlainObject
// ---------------------------------------------------------------------------
describe('isPlainObject', () => {
  it('returns true for plain objects', () => {
    expect(isPlainObject({})).toBe(true);
    expect(isPlainObject({ a: 1 })).toBe(true);
    expect(isPlainObject(Object.create(null))).toBe(true);
  });

  it('returns false for arrays', () => {
    expect(isPlainObject([])).toBe(false);
  });

  it('returns false for class instances', () => {
    expect(isPlainObject(new Date())).toBe(false);
    expect(isPlainObject(new Map())).toBe(false);
  });

  it('returns false for primitives and null', () => {
    expect(isPlainObject(null)).toBe(false);
    expect(isPlainObject(42)).toBe(false);
    expect(isPlainObject('str')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// deepMerge
// ---------------------------------------------------------------------------
describe('deepMerge', () => {
  it('merges shallow objects', () => {
    const result = deepMerge({ a: 1 }, { b: 2 });
    expect(result).toEqual({ a: 1, b: 2 });
  });

  it('deep merges nested objects', () => {
    const result = deepMerge({ a: { b: 1, c: 2 } }, { a: { d: 3 } });
    expect(result).toEqual({ a: { b: 1, c: 2, d: 3 } });
  });

  it('later sources override earlier keys', () => {
    const result = deepMerge({ a: 1 }, { a: 2 });
    expect(result.a).toBe(2);
  });

  it('mutates and returns the target', () => {
    const target = { a: 1 };
    const returned = deepMerge(target, { b: 2 });
    expect(returned).toBe(target);
  });

  it('handles multiple sources', () => {
    const result = deepMerge({ a: 1 }, { b: 2 }, { c: 3 });
    expect(result).toEqual({ a: 1, b: 2, c: 3 });
  });

  it('does not deep-merge arrays — last value wins', () => {
    const result = deepMerge({ arr: [1, 2] }, { arr: [3] });
    expect(result.arr).toEqual([3]);
  });
});

// ---------------------------------------------------------------------------
// deepClone
// ---------------------------------------------------------------------------
describe('deepClone', () => {
  it('clones plain objects deeply', () => {
    const orig = { a: { b: 1 } };
    const clone = deepClone(orig);
    clone.a.b = 99;
    expect(orig.a.b).toBe(1);
  });

  it('clones arrays', () => {
    const orig = [1, [2, 3]];
    const clone = deepClone(orig);
    (clone[1] as number[])[0] = 99;
    expect((orig[1] as number[])[0]).toBe(2);
  });

  it('clones Date objects', () => {
    const d = new Date('2024-01-01');
    const c = deepClone(d);
    expect(c).toEqual(d);
    expect(c).not.toBe(d);
  });

  it('clones RegExp', () => {
    const r = /abc/gi;
    const c = deepClone(r);
    expect(c.source).toBe('abc');
    expect(c.flags).toBe('gi');
    expect(c).not.toBe(r);
  });

  it('clones Map', () => {
    const m = new Map([['key', { val: 1 }]]);
    const c = deepClone(m);
    c.get('key')!.val = 99;
    expect(m.get('key')!.val).toBe(1);
  });

  it('clones Set', () => {
    const s = new Set([1, 2, 3]);
    const c = deepClone(s);
    expect(c).toEqual(s);
    expect(c).not.toBe(s);
  });

  it('returns primitives as-is', () => {
    expect(deepClone(42)).toBe(42);
    expect(deepClone(null)).toBe(null);
    expect(deepClone('str')).toBe('str');
  });
});

// ---------------------------------------------------------------------------
// deepFreeze
// ---------------------------------------------------------------------------
describe('deepFreeze', () => {
  it('freezes the top-level object', () => {
    const obj = deepFreeze({ a: 1 });
    expect(Object.isFrozen(obj)).toBe(true);
  });

  it('freezes nested objects', () => {
    const obj = deepFreeze({ nested: { x: 1 } });
    expect(Object.isFrozen(obj.nested)).toBe(true);
  });

  it('returns the same object reference', () => {
    const orig = { a: 1 };
    expect(deepFreeze(orig)).toBe(orig);
  });
});

// ---------------------------------------------------------------------------
// getByPath / setByPath
// ---------------------------------------------------------------------------
describe('getByPath', () => {
  it('retrieves deeply nested values', () => {
    expect(getByPath({ a: { b: { c: 42 } } }, 'a.b.c')).toBe(42);
  });

  it('returns defaultValue for missing paths', () => {
    expect(getByPath({ a: 1 }, 'a.b.c', 'default')).toBe('default');
  });

  it('returns undefined when path absent and no default', () => {
    expect(getByPath({}, 'x')).toBeUndefined();
  });
});

describe('setByPath', () => {
  it('sets a deeply nested value', () => {
    const obj = setByPath({}, 'a.b.c', 42);
    expect((obj as { a: { b: { c: number } } }).a.b.c).toBe(42);
  });

  it('creates intermediate objects', () => {
    const result = setByPath({}, 'x.y', 'hello');
    expect(getByPath(result, 'x.y')).toBe('hello');
  });
});

// ---------------------------------------------------------------------------
// isClass
// ---------------------------------------------------------------------------
describe('isClass', () => {
  it('returns true for class declarations', () => {
    class Foo {}
    expect(isClass(Foo)).toBe(true);
  });

  it('returns false for regular functions', () => {
    expect(isClass(function () {})).toBe(false);
  });

  it('returns false for arrow functions', () => {
    expect(isClass(() => {})).toBe(false);
  });

  it('returns false for non-functions', () => {
    expect(isClass(42)).toBe(false);
    expect(isClass(null)).toBe(false);
    expect(isClass({})).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// deepEqual
// ---------------------------------------------------------------------------
describe('deepEqual', () => {
  it('compares primitives', () => {
    expect(deepEqual(1, 1)).toBe(true);
    expect(deepEqual(1, 2)).toBe(false);
    expect(deepEqual('a', 'a')).toBe(true);
  });

  it('compares nested objects', () => {
    expect(deepEqual({ a: { b: 1 } }, { a: { b: 1 } })).toBe(true);
    expect(deepEqual({ a: { b: 1 } }, { a: { b: 2 } })).toBe(false);
  });

  it('compares arrays', () => {
    expect(deepEqual([1, 2, [3]], [1, 2, [3]])).toBe(true);
    expect(deepEqual([1], [1, 2])).toBe(false);
  });

  it('compares Date objects', () => {
    expect(deepEqual(new Date('2024-01-01'), new Date('2024-01-01'))).toBe(true);
    expect(deepEqual(new Date('2024-01-01'), new Date('2024-01-02'))).toBe(false);
  });

  it('compares Map objects', () => {
    expect(deepEqual(new Map([['a', 1]]), new Map([['a', 1]]))).toBe(true);
    expect(deepEqual(new Map([['a', 1]]), new Map([['a', 2]]))).toBe(false);
  });

  it('compares Set objects', () => {
    expect(deepEqual(new Set([1, 2]), new Set([1, 2]))).toBe(true);
    expect(deepEqual(new Set([1]), new Set([1, 2]))).toBe(false);
  });

  it('handles null', () => {
    expect(deepEqual(null, null)).toBe(true);
    expect(deepEqual(null, undefined)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// sleep
// ---------------------------------------------------------------------------
describe('sleep', () => {
  it('resolves after the given delay', async () => {
    const start = Date.now();
    await sleep(50);
    expect(Date.now() - start).toBeGreaterThanOrEqual(40);
  });
});

// ---------------------------------------------------------------------------
// retry
// ---------------------------------------------------------------------------
describe('retry', () => {
  it('returns the value on first success', async () => {
    const fn = vi.fn().mockResolvedValue(42);
    const result = await retry(fn, { attempts: 3 });
    expect(result).toBe(42);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('retries on failure and succeeds eventually', async () => {
    let calls = 0;
    const fn = vi.fn().mockImplementation(async () => {
      calls++;
      if (calls < 3) throw new Error('fail');
      return 'ok';
    });
    const result = await retry(fn, { attempts: 5, delay: 10 });
    expect(result).toBe('ok');
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('throws after exhausting all attempts', async () => {
    const fn = vi.fn().mockRejectedValue(new Error('always fails'));
    await expect(retry(fn, { attempts: 3, delay: 10 })).rejects.toThrow('always fails');
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('respects retryWhen predicate', async () => {
    const fn = vi.fn().mockRejectedValue(new TypeError('type error'));
    await expect(
      retry(fn, { attempts: 3, delay: 10, retryWhen: (e) => !(e instanceof TypeError) }),
    ).rejects.toThrow('type error');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('calls onRetry on each failure', async () => {
    let calls = 0;
    const onRetry = vi.fn();
    const fn = vi.fn().mockImplementation(async () => {
      calls++;
      if (calls < 3) throw new Error('retry me');
      return 'done';
    });
    await retry(fn, { attempts: 5, delay: 10, onRetry });
    expect(onRetry).toHaveBeenCalledTimes(2);
  });
});

// ---------------------------------------------------------------------------
// createDeferred
// ---------------------------------------------------------------------------
describe('createDeferred', () => {
  it('resolves via the exposed resolve handle', async () => {
    const d = createDeferred<number>();
    d.resolve(42);
    expect(await d.promise).toBe(42);
  });

  it('rejects via the exposed reject handle', async () => {
    const d = createDeferred<number>();
    d.reject(new Error('rejected'));
    await expect(d.promise).rejects.toThrow('rejected');
  });
});

// ---------------------------------------------------------------------------
// withTimeout
// ---------------------------------------------------------------------------
describe('withTimeout', () => {
  it('resolves if the promise finishes in time', async () => {
    const result = await withTimeout(Promise.resolve('ok'), 1000);
    expect(result).toBe('ok');
  });

  it('rejects with timeout message when time elapses', async () => {
    const slow = new Promise<void>((r) => setTimeout(r, 500));
    await expect(withTimeout(slow, 30, 'slowOp')).rejects.toThrow("slowOp");
  });
});

// ---------------------------------------------------------------------------
// debounce
// ---------------------------------------------------------------------------
describe('debounce', () => {
  it('delays invocation until wait has elapsed', async () => {
    const fn = vi.fn();
    const debounced = debounce(fn, 50);
    debounced();
    debounced();
    debounced();
    expect(fn).not.toHaveBeenCalled();
    await sleep(80);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// throttle
// ---------------------------------------------------------------------------
describe('throttle', () => {
  it('calls the function at most once per limit', async () => {
    const fn = vi.fn();
    const throttled = throttle(fn, 50);
    throttled();
    throttled();
    throttled();
    // First call fires immediately
    expect(fn).toHaveBeenCalledTimes(1);
    await sleep(80);
    // After limit passes, the trailing call should have fired
    expect(fn.mock.calls.length).toBeGreaterThanOrEqual(1);
  });
});

// ---------------------------------------------------------------------------
// memoize
// ---------------------------------------------------------------------------
describe('memoize', () => {
  it('caches results for repeated calls with same args', () => {
    let count = 0;
    const fn = memoize((n: number) => {
      count++;
      return n * 2;
    });
    expect(fn(5)).toBe(10);
    expect(fn(5)).toBe(10);
    expect(count).toBe(1);
  });

  it('recomputes for different args', () => {
    let count = 0;
    const fn = memoize((n: number) => {
      count++;
      return n * 2;
    });
    fn(1);
    fn(2);
    expect(count).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// once
// ---------------------------------------------------------------------------
describe('once', () => {
  it('calls the original function only once', () => {
    let count = 0;
    const fn = once(() => {
      count++;
      return count;
    });
    expect(fn()).toBe(1);
    expect(fn()).toBe(1);
    expect(count).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// String utilities
// ---------------------------------------------------------------------------
describe('toKebabCase', () => {
  it('converts camelCase to kebab-case', () => {
    expect(toKebabCase('helloWorld')).toBe('hello-world');
  });

  it('converts PascalCase to kebab-case', () => {
    expect(toKebabCase('MyComponent')).toBe('my-component');
  });

  it('handles single word', () => {
    expect(toKebabCase('hello')).toBe('hello');
  });
});

describe('toCamelCase', () => {
  it('converts kebab-case to camelCase', () => {
    expect(toCamelCase('hello-world')).toBe('helloWorld');
  });

  it('converts snake_case to camelCase', () => {
    expect(toCamelCase('my_service')).toBe('myService');
  });
});

describe('capitalize', () => {
  it('capitalises the first letter', () => {
    expect(capitalize('hello')).toBe('Hello');
  });

  it('handles empty string', () => {
    expect(capitalize('')).toBe('');
  });
});

describe('truncate', () => {
  it('truncates long strings', () => {
    const result = truncate('Hello, World!', 8);
    expect(result.length).toBeLessThanOrEqual(8);
    expect(result.endsWith('…')).toBe(true);
  });

  it('returns original string if short enough', () => {
    expect(truncate('Hi', 10)).toBe('Hi');
  });
});

// ---------------------------------------------------------------------------
// Array utilities
// ---------------------------------------------------------------------------
describe('unique', () => {
  it('removes duplicates', () => {
    expect(unique([1, 2, 2, 3, 3])).toEqual([1, 2, 3]);
  });
});

describe('groupBy', () => {
  it('groups by key function', () => {
    const result = groupBy([1, 2, 3, 4], (n) => (n % 2 === 0 ? 'even' : 'odd'));
    expect(result.get('even')).toEqual([2, 4]);
    expect(result.get('odd')).toEqual([1, 3]);
  });
});

describe('chunk', () => {
  it('splits into chunks of the given size', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it('throws for size <= 0', () => {
    expect(() => chunk([1, 2], 0)).toThrow();
  });
});

describe('flatten', () => {
  it('flattens one level deep', () => {
    expect(flatten([[1, 2], [3, 4]])).toEqual([1, 2, 3, 4]);
  });

  it('does not flatten deeper than one level', () => {
    const result = flatten([[1, [2, 3]], [4]]);
    expect(result).toEqual([1, [2, 3], 4]);
  });
});

// ---------------------------------------------------------------------------
// Type guards
// ---------------------------------------------------------------------------
describe('type guards', () => {
  it('isObject', () => {
    expect(isObject({})).toBe(true);
    expect(isObject(null)).toBe(false);
    expect(isObject(42)).toBe(false);
  });

  it('isFunction', () => {
    expect(isFunction(() => {})).toBe(true);
    expect(isFunction(42)).toBe(false);
  });

  it('isString', () => {
    expect(isString('hello')).toBe(true);
    expect(isString(42)).toBe(false);
  });

  it('isNumber', () => {
    expect(isNumber(42)).toBe(true);
    expect(isNumber(NaN)).toBe(false);
    expect(isNumber('42')).toBe(false);
  });

  it('isBoolean', () => {
    expect(isBoolean(true)).toBe(true);
    expect(isBoolean(1)).toBe(false);
  });

  it('isNullish', () => {
    expect(isNullish(null)).toBe(true);
    expect(isNullish(undefined)).toBe(true);
    expect(isNullish(0)).toBe(false);
  });

  it('isPromise', () => {
    expect(isPromise(Promise.resolve())).toBe(true);
    expect(isPromise({ then: () => {} })).toBe(true);
    expect(isPromise(42)).toBe(false);
  });
});
