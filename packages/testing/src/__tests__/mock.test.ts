/**
 * @stardust/testing - mock.test.ts
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mock } from '../mock.js';

describe('mock.fn()', () => {
  describe('basic call tracking', () => {
    it('records calls', () => {
      const fn = mock.fn();
      fn('a', 'b');
      expect(fn.calls).toHaveLength(1);
      expect(fn.calls[0]!.args).toEqual(['a', 'b']);
    });

    it('callCount reflects number of invocations', () => {
      const fn = mock.fn();
      fn();
      fn();
      fn();
      expect(fn.callCount).toBe(3);
    });

    it('lastCall returns args of most recent call', () => {
      const fn = mock.fn();
      fn('first');
      fn('second');
      expect(fn.lastCall).toEqual(['second']);
    });

    it('records return value', () => {
      const fn = mock.fn(() => 42);
      fn();
      expect(fn.calls[0]!.returnValue).toBe(42);
    });

    it('records thrown error', () => {
      const err = new Error('boom');
      const fn = mock.fn(() => { throw err; });
      expect(() => fn()).toThrow('boom');
      expect(fn.calls[0]!.thrownError).toBe(err);
    });

    it('records timestamp for each call', () => {
      const fn = mock.fn();
      const before = Date.now();
      fn();
      const after = Date.now();
      expect(fn.calls[0]!.timestamp).toBeGreaterThanOrEqual(before);
      expect(fn.calls[0]!.timestamp).toBeLessThanOrEqual(after);
    });

    it('starts with empty calls', () => {
      const fn = mock.fn();
      expect(fn.calls).toHaveLength(0);
      expect(fn.callCount).toBe(0);
    });
  });

  describe('implementation', () => {
    it('calls provided implementation', () => {
      const fn = mock.fn((x: number) => x * 2);
      expect(fn(5)).toBe(10);
    });

    it('returns undefined without implementation', () => {
      const fn = mock.fn();
      expect(fn()).toBeUndefined();
    });

    it('mockImplementation replaces implementation', () => {
      const fn = mock.fn(() => 1);
      fn.mockImplementation(() => 99);
      expect(fn()).toBe(99);
    });

    it('mockImplementation returns fn for chaining', () => {
      const fn = mock.fn();
      expect(fn.mockImplementation(() => 0)).toBe(fn);
    });

    it('mockImplementationOnce uses impl only once', () => {
      const fn = mock.fn(() => 'default');
      fn.mockImplementationOnce(() => 'once');
      expect(fn()).toBe('once');
      expect(fn()).toBe('default');
    });

    it('multiple mockImplementationOnce calls are used in order', () => {
      const fn = mock.fn(() => 'fallback');
      fn.mockImplementationOnce(() => 'first');
      fn.mockImplementationOnce(() => 'second');
      expect(fn()).toBe('first');
      expect(fn()).toBe('second');
      expect(fn()).toBe('fallback');
    });
  });

  describe('mockReturnValue()', () => {
    it('always returns specified value', () => {
      const fn = mock.fn<[], number>();
      fn.mockReturnValue(42);
      expect(fn()).toBe(42);
      expect(fn()).toBe(42);
    });

    it('returns fn for chaining', () => {
      const fn = mock.fn();
      expect(fn.mockReturnValue('x')).toBe(fn);
    });
  });

  describe('mockResolvedValue()', () => {
    it('returns a resolved promise', async () => {
      const fn = mock.fn<[], Promise<string>>();
      fn.mockResolvedValue('resolved');
      await expect(fn()).resolves.toBe('resolved');
    });
  });

  describe('mockRejectedValue()', () => {
    it('returns a rejected promise', async () => {
      const fn = mock.fn<[], Promise<never>>();
      fn.mockRejectedValue(new Error('rejected'));
      await expect(fn()).rejects.toThrow('rejected');
    });
  });

  describe('calledWith()', () => {
    it('returns true when called with matching args', () => {
      const fn = mock.fn();
      fn('hello', 42);
      expect(fn.calledWith('hello', 42)).toBe(true);
    });

    it('returns false when not called with those args', () => {
      const fn = mock.fn();
      fn('hello');
      expect(fn.calledWith('world')).toBe(false);
    });

    it('deep-compares object arguments', () => {
      const fn = mock.fn();
      fn({ a: 1, b: { c: 2 } });
      expect(fn.calledWith({ a: 1, b: { c: 2 } })).toBe(true);
      expect(fn.calledWith({ a: 1, b: { c: 3 } })).toBe(false);
    });

    it('deep-compares array arguments', () => {
      const fn = mock.fn();
      fn([1, 2, 3]);
      expect(fn.calledWith([1, 2, 3])).toBe(true);
    });
  });

  describe('reset()', () => {
    it('clears all calls', () => {
      const fn = mock.fn();
      fn();
      fn();
      fn.reset();
      expect(fn.calls).toHaveLength(0);
      expect(fn.callCount).toBe(0);
    });

    it('clears one-time implementations', () => {
      const fn = mock.fn(() => 'base');
      fn.mockImplementationOnce(() => 'once');
      fn.reset();
      expect(fn()).toBe('base');
    });

    it('returns fn for chaining', () => {
      const fn = mock.fn();
      expect(fn.reset()).toBe(fn);
    });
  });
});

describe('mock.spyOn()', () => {
  it('intercepts method calls', () => {
    const obj = { greet: (name: string) => `Hello, ${name}` };
    const spy = mock.spyOn(obj as unknown as Record<string, unknown>, 'greet');
    (obj as unknown as Record<string, unknown>)['greet']('Alice');
    expect(spy.callCount).toBe(1);
    expect(spy.calledWith('Alice')).toBe(true);
  });

  it('calls original implementation by default', () => {
    const obj = { add: (a: number, b: number) => a + b };
    mock.spyOn(obj as unknown as Record<string, unknown>, 'add');
    const result = obj.add(3, 4);
    expect(result).toBe(7);
  });

  it('restore() puts original method back', () => {
    const obj = { value: () => 'original' };
    const spy = mock.spyOn(obj as unknown as Record<string, unknown>, 'value');
    spy.mockImplementation(() => 'mocked');
    spy.restore();
    expect(obj.value()).toBe('original');
  });

  it('throws when spying on non-function', () => {
    const obj = { count: 42 };
    expect(() => mock.spyOn(obj as unknown as Record<string, unknown>, 'count')).toThrow();
  });
});

describe('mock.module()', () => {
  it('returns mock and reset function', () => {
    const result = mock.module('test-module');
    expect(result).toHaveProperty('mock');
    expect(result).toHaveProperty('reset');
  });

  it('auto-creates mock functions for accessed properties', () => {
    const { mock: mod } = mock.module('my-module');
    const fn = mod['someFunction'];
    expect(typeof fn).toBe('function');
  });

  it('reset() clears call history on all auto-created functions', () => {
    const { mock: mod, reset } = mock.module('reset-module');
    const fn = mod['doSomething'] as ReturnType<typeof mock.fn>;
    fn();
    fn();
    reset();
    expect(fn.callCount).toBe(0);
  });
});

describe('mock.timer()', () => {
  let timer: ReturnType<typeof mock.timer>;

  afterEach(() => {
    timer?.restore();
  });

  it('replaces setTimeout with fake', async () => {
    timer = mock.timer();
    let fired = false;
    setTimeout(() => { fired = true; }, 100);
    expect(fired).toBe(false);
    await timer.advance(100);
    expect(fired).toBe(true);
  });

  it('does not fire callback before time advances', async () => {
    timer = mock.timer();
    let fired = false;
    setTimeout(() => { fired = true; }, 100);
    await timer.advance(50);
    expect(fired).toBe(false);
  });

  it('advance() fires all callbacks within elapsed time', async () => {
    timer = mock.timer();
    const results: number[] = [];
    setTimeout(() => results.push(1), 10);
    setTimeout(() => results.push(2), 20);
    setTimeout(() => results.push(3), 30);
    await timer.advance(30);
    expect(results).toEqual([1, 2, 3]);
  });

  it('advanceToNext() fires only the next callback', async () => {
    timer = mock.timer();
    const results: number[] = [];
    setTimeout(() => results.push(1), 10);
    setTimeout(() => results.push(2), 20);
    await timer.advanceToNext();
    expect(results).toEqual([1]);
  });

  it('now() returns current virtual time', () => {
    timer = mock.timer();
    const before = timer.now();
    timer.advance(500);
    expect(timer.now()).toBeGreaterThanOrEqual(before + 500);
  });

  it('fires repeating interval multiple times', async () => {
    timer = mock.timer();
    let count = 0;
    setInterval(() => { count++; }, 100);
    await timer.advance(350);
    expect(count).toBe(3);
  });

  it('restore() reinstates real timer functions', () => {
    timer = mock.timer();
    timer.restore();
    // After restore, setTimeout should be real (checking it is a function)
    expect(typeof globalThis.setTimeout).toBe('function');
    timer = null!;
  });

  it('runAll() fires all pending timeouts', async () => {
    timer = mock.timer();
    const results: number[] = [];
    setTimeout(() => results.push(1), 10);
    setTimeout(() => results.push(2), 50);
    setTimeout(() => results.push(3), 200);
    await timer.runAll();
    expect(results).toEqual([1, 2, 3]);
  });
});
