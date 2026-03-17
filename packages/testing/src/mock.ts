/**
 * @stardust/testing - Mocking Utilities
 *
 * Provides mock functions, spies, module mocks, and fake timers
 * for use in unit and integration tests.
 */

import type { FakeTimer, MockCall, MockFunction } from './types.js';

// ---------------------------------------------------------------------------
// Internal mock function implementation
// ---------------------------------------------------------------------------

function createMockFn<TArgs extends unknown[] = unknown[], TReturn = unknown>(
  implementation?: (...args: TArgs) => TReturn,
): MockFunction<TArgs, TReturn> {
  const calls: MockCall<TArgs>[] = [];
  let currentImpl: ((...args: TArgs) => TReturn) | undefined = implementation;
  let onceImpls: Array<(...args: TArgs) => TReturn> = [];
  let originalRef: { obj: Record<string, unknown>; key: string } | undefined;

  const fn = function (...args: TArgs): TReturn {
    let returnValue: TReturn;
    let thrownError: unknown = null;

    // Use one-time implementation if available
    const onceImpl = onceImpls.shift();
    const implToUse = onceImpl ?? currentImpl;

    try {
      if (implToUse) {
        returnValue = implToUse(...args);
      } else {
        returnValue = undefined as unknown as TReturn;
      }
    } catch (err) {
      thrownError = err;
      calls.push({ args, returnValue: undefined, thrownError, timestamp: Date.now() });
      throw err;
    }

    calls.push({ args, returnValue, thrownError, timestamp: Date.now() });
    return returnValue;
  } as unknown as MockFunction<TArgs, TReturn>;

  // Attach metadata
  Object.defineProperty(fn, 'calls', {
    get: () => calls,
    enumerable: true,
  });

  Object.defineProperty(fn, 'callCount', {
    get: () => calls.length,
    enumerable: true,
  });

  Object.defineProperty(fn, 'lastCall', {
    get: () => calls[calls.length - 1]?.args,
    enumerable: true,
  });

  fn.mockReturnValue = (value: TReturn): typeof fn => {
    currentImpl = () => value;
    return fn;
  };

  fn.mockResolvedValue = (value: Awaited<TReturn>): typeof fn => {
    currentImpl = () => Promise.resolve(value) as unknown as TReturn;
    return fn;
  };

  fn.mockRejectedValue = (error: unknown): typeof fn => {
    currentImpl = () => Promise.reject(error) as unknown as TReturn;
    return fn;
  };

  fn.mockImplementation = (newImpl: (...args: TArgs) => TReturn): typeof fn => {
    currentImpl = newImpl;
    return fn;
  };

  fn.mockImplementationOnce = (onceImpl: (...args: TArgs) => TReturn): typeof fn => {
    onceImpls.push(onceImpl);
    return fn;
  };

  fn.calledWith = (...expectedArgs: TArgs): boolean => {
    return calls.some((call) => {
      if (call.args.length !== expectedArgs.length) return false;
      return call.args.every((arg, i) => deepEqual(arg, expectedArgs[i]));
    });
  };

  fn.reset = (): typeof fn => {
    calls.length = 0;
    onceImpls = [];
    return fn;
  };

  fn.restore = (): void => {
    if (originalRef) {
      originalRef.obj[originalRef.key] = currentImpl;
    }
  };

  // Internal: store original ref for spy restoration
  (fn as unknown as Record<string, unknown>).__originalRef = (
    obj: Record<string, unknown>,
    key: string,
  ) => {
    originalRef = { obj, key };
  };

  return fn;
}

// ---------------------------------------------------------------------------
// Deep equality helper
// ---------------------------------------------------------------------------

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null) return a === b;
  if (typeof a !== typeof b) return false;
  if (typeof a !== 'object') return a === b;

  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((item, idx) => deepEqual(item, b[idx]));
  }

  if (Array.isArray(a) !== Array.isArray(b)) return false;

  const aObj = a as Record<string, unknown>;
  const bObj = b as Record<string, unknown>;
  const aKeys = Object.keys(aObj);
  const bKeys = Object.keys(bObj);

  if (aKeys.length !== bKeys.length) return false;
  return aKeys.every((key) => deepEqual(aObj[key], bObj[key]));
}

// ---------------------------------------------------------------------------
// Fake Timers
// ---------------------------------------------------------------------------

interface ScheduledCallback {
  id: number;
  type: 'timeout' | 'interval';
  callback: () => void;
  delay: number;
  nextFireAt: number;
  cleared: boolean;
}

function createFakeTimer(): FakeTimer {
  let currentTime = Date.now();
  let idCounter = 0;
  const scheduled: ScheduledCallback[] = [];

  // Save originals
  const origSetTimeout = globalThis.setTimeout;
  const origSetInterval = globalThis.setInterval;
  const origClearTimeout = globalThis.clearTimeout;
  const origClearInterval = globalThis.clearInterval;
  const origDateNow = Date.now;

  // Install fakes
  const fakeSetTimeout = (callback: () => void, delay = 0): number => {
    const id = ++idCounter;
    scheduled.push({
      id,
      type: 'timeout',
      callback,
      delay,
      nextFireAt: currentTime + delay,
      cleared: false,
    });
    return id;
  };

  const fakeSetInterval = (callback: () => void, delay = 0): number => {
    const id = ++idCounter;
    scheduled.push({
      id,
      type: 'interval',
      callback,
      delay,
      nextFireAt: currentTime + delay,
      cleared: false,
    });
    return id;
  };

  const fakeClearTimeout = (id: number): void => {
    const entry = scheduled.find((s) => s.id === id);
    if (entry) entry.cleared = true;
  };

  const fakeClearInterval = fakeClearTimeout;

  // Apply overrides
  (globalThis as unknown as Record<string, unknown>).setTimeout = fakeSetTimeout;
  (globalThis as unknown as Record<string, unknown>).setInterval = fakeSetInterval;
  (globalThis as unknown as Record<string, unknown>).clearTimeout = fakeClearTimeout;
  (globalThis as unknown as Record<string, unknown>).clearInterval = fakeClearInterval;
  Date.now = () => currentTime;

  function runPendingAt(targetTime: number): void {
    // Run all callbacks whose nextFireAt <= targetTime, in order
    let safety = 10000;
    while (safety-- > 0) {
      const pending = scheduled
        .filter((s) => !s.cleared && s.nextFireAt <= targetTime)
        .sort((a, b) => a.nextFireAt - b.nextFireAt);

      if (pending.length === 0) break;

      const next = pending[0];
      if (!next) break;

      currentTime = next.nextFireAt;
      if (next.type === 'timeout') {
        next.cleared = true;
      } else {
        // Reschedule interval
        next.nextFireAt = currentTime + next.delay;
      }
      next.callback();
    }
    currentTime = targetTime;
  }

  const timer: FakeTimer = {
    advance: async (ms: number): Promise<void> => {
      const target = currentTime + ms;
      runPendingAt(target);
      // Allow microtasks to flush
      await Promise.resolve();
    },

    advanceToNext: async (): Promise<void> => {
      const next = scheduled
        .filter((s) => !s.cleared)
        .sort((a, b) => a.nextFireAt - b.nextFireAt)[0];

      if (!next) return;
      const target = next.nextFireAt;
      runPendingAt(target);
      await Promise.resolve();
    },

    runAll: async (): Promise<void> => {
      let safety = 1000;
      while (safety-- > 0) {
        const pending = scheduled.filter((s) => !s.cleared);
        if (pending.length === 0) break;
        // Only run timeouts to avoid infinite loop with intervals
        const timeouts = pending.filter((s) => s.type === 'timeout');
        if (timeouts.length === 0) break;
        const maxTime = Math.max(...timeouts.map((s) => s.nextFireAt));
        runPendingAt(maxTime);
        await Promise.resolve();
      }
    },

    restore: (): void => {
      (globalThis as unknown as Record<string, unknown>).setTimeout = origSetTimeout;
      (globalThis as unknown as Record<string, unknown>).setInterval = origSetInterval;
      (globalThis as unknown as Record<string, unknown>).clearTimeout = origClearTimeout;
      (globalThis as unknown as Record<string, unknown>).clearInterval = origClearInterval;
      Date.now = origDateNow;
      scheduled.length = 0;
    },

    now: (): number => currentTime,
  };

  return timer;
}

// ---------------------------------------------------------------------------
// Module mock registry
// ---------------------------------------------------------------------------

interface ModuleMockEntry {
  name: string;
  factory: () => Record<string, unknown>;
  instance: Record<string, unknown> | null;
}

const moduleRegistry = new Map<string, ModuleMockEntry>();

function createModuleMock(name: string): {
  mock: Record<string, unknown>;
  reset: () => void;
} {
  const functions = new Map<string, MockFunction>();
  const handler: ProxyHandler<Record<string, unknown>> = {
    get(_target, prop: string) {
      if (!functions.has(prop)) {
        functions.set(prop, createMockFn());
      }
      return functions.get(prop);
    },
  };

  const proxy = new Proxy({} as Record<string, unknown>, handler);

  moduleRegistry.set(name, {
    name,
    factory: () => proxy,
    instance: proxy,
  });

  return {
    mock: proxy,
    reset: () => {
      for (const fn of functions.values()) {
        fn.reset();
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Public mock namespace
// ---------------------------------------------------------------------------

export const mock = {
  /**
   * Create a mock function with optional implementation.
   */
  fn<TArgs extends unknown[] = unknown[], TReturn = unknown>(
    implementation?: (...args: TArgs) => TReturn,
  ): MockFunction<TArgs, TReturn> {
    return createMockFn<TArgs, TReturn>(implementation);
  },

  /**
   * Spy on an existing object method, wrapping it in a mock function.
   * The original method is called unless overridden via mockImplementation.
   */
  spyOn<TObj extends Record<string, unknown>, TKey extends keyof TObj>(
    obj: TObj,
    method: TKey,
  ): MockFunction {
    const original = obj[method] as (...args: unknown[]) => unknown;
    if (typeof original !== 'function') {
      throw new Error(`Cannot spy on non-function property '${String(method)}'`);
    }

    const spy = createMockFn((...args: unknown[]) => original.apply(obj, args));

    // Store reference for restore
    (spy as unknown as Record<string, unknown>).__originalRef?.(
      obj as unknown as Record<string, unknown>,
      String(method),
    );

    // Stash original for restoration
    const origVal = obj[method];
    spy.restore = () => {
      obj[method] = origVal;
    };

    obj[method] = spy as unknown as TObj[TKey];
    return spy;
  },

  /**
   * Create a module-level mock that returns auto-mocked functions.
   */
  module(name: string): { mock: Record<string, unknown>; reset: () => void } {
    return createModuleMock(name);
  },

  /**
   * Create fake timers that replace global setTimeout/setInterval/Date.now.
   */
  timer(): FakeTimer {
    return createFakeTimer();
  },
};

export { createMockFn, deepEqual };
export type { MockCall, MockFunction };
